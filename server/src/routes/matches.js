// Everything under /api/matches.
const express = require('express');
const { Match, Ball, Prediction, ChatMessage, PlayerCareer } = require('../models');
const { getLeaderboard } = require('../engine');
const { validatePrediction, isLocked } = require('../lib/predictions');
const { RateLimiter } = require('../lib/rateLimiter');
const { moderate } = require('../lib/moderation');
const { buildFacts } = require('../lib/stats');
const { answerQuestion } = require('../lib/ask');
const { runRate } = require('../lib/scoreboard');
const { FORCED_OUTCOMES } = require('../lib/simulator');
const { TEAMS, roleOf, profileOf } = require('../lib/teams');
const { wrap } = require('./wrap');

const MATCH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;
const MAX_BALLS_PER_REQUEST = 5000;
const MAX_CHAT_LENGTH = 280;
const MAX_QUESTION_LENGTH = 300;
const MAX_COMMENTARY_LENGTH = 200;

// "3.2" overs -> 20 legal balls.
function ballsFromOvers(oversText) {
  const [overs, balls] = oversText.split('.').map(Number);
  return overs * 6 + balls;
}

// "Arjun Varma" -> "arjun-varma", used in profile page addresses.
function slugOf(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const perHundred = (runs, balls) => (balls > 0 ? Math.round((runs * 1000) / balls) / 10 : 0);

// Career totals with the rates people expect to see worked out.
function careerView(career) {
  if (!career) return null;
  return {
    matches: career.matches,
    runs: career.runs,
    ballsFaced: career.ballsFaced,
    fours: career.fours,
    sixes: career.sixes,
    highScore: career.highScore,
    average: career.outs > 0 ? Math.round((career.runs * 10) / career.outs) / 10 : null, // runs per dismissal
    strikeRate: perHundred(career.runs, career.ballsFaced),
    wickets: career.wickets,
    overs: `${Math.floor(career.ballsBowled / 6)}.${career.ballsBowled % 6}`,
    runsConceded: career.runsConceded,
    economy: runRate(career.runsConceded, career.ballsBowled),
  };
}

// How one player has done against each opponent, from the stored balls.
// As a batter: against every bowler faced. As a bowler: against every batter bowled to.
function headToHead(name, balls) {
  const rows = new Map(); // "bat|Opponent" or "bowl|Opponent" -> row
  for (const ball of balls) {
    const asBatter = ball.batter === name;
    const asBowler = ball.bowler === name;
    if (!asBatter && !asBowler) continue;
    const opponent = asBatter ? ball.bowler : ball.batter;
    const key = `${asBatter ? 'bat' : 'bowl'}|${opponent}`;
    if (!rows.has(key)) rows.set(key, { as: asBatter ? 'batter' : 'bowler', opponent, opponentSlug: slugOf(opponent), balls: 0, runs: 0, dismissals: 0 });
    const row = rows.get(key);
    if (ball.extraType !== 'wide') row.balls += 1;
    row.runs += ball.runs;
    if (ball.wicket && ball.wicketKind !== 'run out') row.dismissals += 1;
  }
  return [...rows.values()].sort((a, b) => b.balls - a.balls);
}

// Every player of both teams with their profile, their figures in the match
// being played and, when `careers` (name -> stored totals) is given, the
// matches, runs and wickets from their finished matches.
function playersWithStats(facts, careers = new Map()) {
  const batting = new Map();
  const bowling = new Map();
  for (const innings of facts.innings) {
    for (const batter of innings.batters) batting.set(batter.name, batter);
    for (const bowler of innings.bowlers) bowling.set(bowler.name, bowler);
  }
  return TEAMS.flatMap((team) => team.players.map((name, index) => {
    const bat = batting.get(name);
    const bowl = bowling.get(name);
    const career = careers.get(name);
    const profile = profileOf(name);
    return {
      name,
      slug: slugOf(name),
      age: profile.age,
      bats: profile.bats,
      bowls: profile.bowls,
      // Earlier seasons (fixed, from lib/teams.js) plus this tournament's stored totals.
      totals: {
        matches: profile.before.matches + (career ? career.matches : 0),
        runs: profile.before.runs + (career ? career.runs : 0),
        wickets: profile.before.wickets + (career ? career.wickets : 0),
      },
      team: team.name,
      teamSlug: slugOf(team.name),
      teamShort: team.short,
      color: team.color,
      role: roleOf(index),
      number: index + 1,
      batting: bat ? {
        runs: bat.runs,
        balls: bat.balls,
        fours: bat.fours,
        sixes: bat.sixes,
        out: bat.out,
        strikeRate: perHundred(bat.runs, bat.balls),
      } : null,
      bowling: bowl ? {
        overs: bowl.overs,
        runs: bowl.runs,
        wickets: bowl.wickets,
        economy: runRate(bowl.runs, ballsFromOvers(bowl.overs)),
      } : null,
    };
  }));
}

function publicMatch(match, engine) {
  return {
    id: match._id,
    title: match.title,
    teams: match.teams,
    status: engine && engine.running ? 'live' : 'paused',
    history: match.history || [],
    record: match.record || { home: 0, away: 0, ties: 0 },
    format: 'T20',
    ...(engine ? engine.snapshot() : {}),
  };
}

function createMatchesRouter({ auth, registry, hub, llm }) {
  const router = express.Router();
  const { requireAuth, optionalAuth, requireRole } = auth;

  const chatLimiter = new RateLimiter({ limit: 5, windowMs: 10_000 }); // the brief: 5 per 10 s
  const askLimiter = new RateLimiter({ limit: 10, windowMs: 60_000 });
  setInterval(() => { chatLimiter.sweep(); askLimiter.sweep(); }, 60_000).unref();

  // Loads the match for every /:id route, or answers 404.
  const loadMatch = wrap(async (req, res, next) => {
    const { id } = req.params;
    if (!MATCH_ID_PATTERN.test(id)) return res.status(404).json({ error: 'Match not found' });
    req.match = await Match.findById(id).lean();
    if (!req.match) return res.status(404).json({ error: 'Match not found' });
    req.engine = registry.get(id);
    next();
  });

  // --- matches ---
  router.get('/', wrap(async (req, res) => {
    const matches = await Match.find().sort({ createdAt: 1 }).lean();
    res.json({ matches: matches.map((match) => publicMatch(match, registry.get(match._id))) });
  }));

  router.get('/:id', loadMatch, (req, res) => {
    const summaries = (req.match.summaries || []).filter((s) => s.cycle === req.match.cycle);
    res.json({ match: { ...publicMatch(req.match, req.engine), summaries } });
  });

  // --- balls: every ball after ?since=<seq>, in order ---
  router.get('/:id/balls', loadMatch, wrap(async (req, res) => {
    const sinceText = req.query.since === undefined ? '0' : String(req.query.since);
    if (!/^\d+$/.test(sinceText)) return res.status(400).json({ error: 'since must be a whole number' });
    const balls = await Ball.find({ matchId: req.match._id, seq: { $gt: Number(sinceText) } })
      .sort({ seq: 1 })
      .limit(MAX_BALLS_PER_REQUEST)
      .select('-_id')
      .lean();
    res.json({ balls });
  }));

  // --- predictions ---
  router.post('/:id/predictions', requireAuth, loadMatch, wrap(async (req, res) => {
    const problem = validatePrediction(req.body);
    if (problem) return res.status(400).json({ error: problem });
    if (!req.engine || !req.engine.running) return res.status(409).json({ error: 'This match is not live' });

    const { innings, over, bucket } = req.body;
    if (isLocked({ innings, over }, req.engine.position())) {
      return res.status(409).json({ error: 'Predictions for this over are locked: it has already started' });
    }

    let prediction;
    try {
      prediction = await Prediction.create({
        matchId: req.match._id,
        cycle: req.engine.cycle,
        userId: req.user._id,
        userName: req.user.name,
        innings,
        over,
        bucket,
      });
    } catch (error) {
      // The unique index refused a second prediction for the same over.
      if (error.code === 11000) return res.status(409).json({ error: 'You have already predicted this over' });
      throw error;
    }

    // The over may have started while we were writing to the database.
    if (prediction.cycle !== req.engine.cycle || isLocked({ innings, over }, req.engine.position())) {
      await Prediction.deleteOne({ _id: prediction._id });
      return res.status(409).json({ error: 'Predictions for this over are locked: it has already started' });
    }

    // Tell everyone how the crowd is leaning (the live percentage bars).
    const counts = await req.engine.predictionCounts(innings, over);
    hub.broadcast(req.match._id, { type: 'predictionStats', innings, over, counts });

    res.status(201).json({
      prediction: { id: String(prediction._id), innings, over, bucket, status: prediction.status, points: prediction.points },
      counts,
    });
  }));

  // How many fans picked each bucket for ?innings=&over= (no auth: only totals).
  router.get('/:id/predictions/stats', loadMatch, wrap(async (req, res) => {
    const innings = Number(req.query.innings);
    const over = Number(req.query.over);
    if (!Number.isInteger(innings) || !Number.isInteger(over)) return res.status(400).json({ error: 'innings and over must be whole numbers' });
    const counts = req.engine ? await req.engine.predictionCounts(innings, over) : { '0-5': 0, '6-10': 0, '11+': 0 };
    res.json({ innings, over, counts });
  }));

  // The logged-in fan's own predictions for the match being played now.
  router.get('/:id/predictions/me', requireAuth, loadMatch, wrap(async (req, res) => {
    const predictions = await Prediction.find({ matchId: req.match._id, cycle: req.match.cycle, userId: req.user._id })
      .sort({ innings: -1, over: -1 })
      .select('-_id innings over bucket status actualRuns points')
      .lean();
    res.json({ predictions });
  }));

  router.get('/:id/leaderboard', loadMatch, wrap(async (req, res) => {
    res.json({ leaderboard: await getLeaderboard(req.match._id) });
  }));

  // --- players and their figures in the current match ---
  router.get('/:id/players', loadMatch, wrap(async (req, res) => {
    const balls = await Ball.find({ matchId: req.match._id, cycle: req.match.cycle }).sort({ seq: 1 }).lean();
    const careers = await PlayerCareer.find({}).lean();
    res.json({ players: playersWithStats(buildFacts(balls), new Map(careers.map((career) => [career._id, career]))) });
  }));

  // One player's profile: this match, career totals and head-to-head records.
  router.get('/:id/players/:slug', loadMatch, wrap(async (req, res) => {
    // Head-to-head uses every stored ball (this match and the one before it).
    const stored = await Ball.find({ matchId: req.match._id }).sort({ seq: 1 }).lean();
    const current = stored.filter((ball) => ball.cycle === req.match.cycle);
    const name = TEAMS.flatMap((team) => team.players).find((n) => slugOf(n) === req.params.slug);
    if (!name) return res.status(404).json({ error: 'Player not found' });

    const career = await PlayerCareer.findById(name).lean();
    const careers = new Map(career ? [[name, career]] : []);
    const player = playersWithStats(buildFacts(current), careers).find((p) => p.name === name);
    res.json({ player: { ...player, career: careerView(career), headToHead: headToHead(player.name, stored) } });
  }));

  // --- chat ---
  router.get('/:id/chat', loadMatch, wrap(async (req, res) => {
    const newestFirst = await ChatMessage.find({ matchId: req.match._id, flagged: { $ne: true } }).sort({ createdAt: -1 }).limit(50).lean();
    const messages = newestFirst.reverse().map((m) => (
      { id: String(m._id), userName: m.userName, text: m.text, createdAt: m.createdAt }
    ));
    res.json({ messages });
  }));

  router.post('/:id/chat', requireAuth, loadMatch, wrap(async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) return res.status(400).json({ error: 'Message text is required' });
    if (text.length > MAX_CHAT_LENGTH) return res.status(400).json({ error: `Messages can be at most ${MAX_CHAT_LENGTH} characters` });

    const limit = chatLimiter.tryConsume(String(req.user._id));
    if (!limit.ok) {
      res.set('Retry-After', String(Math.ceil(limit.retryAfterMs / 1000)));
      return res.status(429).json({ error: 'Slow down: 5 messages per 10 seconds' });
    }

    const verdict = await moderate(text, llm);
    if (!verdict.allowed) {
      // Keep the blocked message for the admin's moderation queue. It is never broadcast.
      await ChatMessage.create({
        matchId: req.match._id, userId: req.user._id, userName: req.user.name, text, flagged: true, flaggedBy: verdict.by,
      });
      return res.status(422).json({ error: 'Message blocked: it breaks the chat rules' });
    }

    const saved = await ChatMessage.create({ matchId: req.match._id, userId: req.user._id, userName: req.user.name, text });
    const message = { id: String(saved._id), userName: saved.userName, text: saved.text, createdAt: saved.createdAt };
    hub.broadcast(req.match._id, { type: 'chat', message });
    res.status(201).json({ message });
  }));

  // The moderation queue: blocked messages, newest first. Admin only.
  router.get('/:id/chat/flagged', requireAuth, requireRole('admin'), loadMatch, wrap(async (req, res) => {
    const flagged = await ChatMessage.find({ matchId: req.match._id, flagged: true }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({
      messages: flagged.map((m) => ({ id: String(m._id), userName: m.userName, text: m.text, flaggedBy: m.flaggedBy, createdAt: m.createdAt })),
    });
  }));

  // --- Ask the match ---
  router.post('/:id/ask', optionalAuth, loadMatch, wrap(async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) return res.status(400).json({ error: 'question is required' });
    if (question.length > MAX_QUESTION_LENGTH) return res.status(400).json({ error: `Questions can be at most ${MAX_QUESTION_LENGTH} characters` });

    const limit = askLimiter.tryConsume(req.user ? String(req.user._id) : `ip:${req.ip}`);
    if (!limit.ok) {
      res.set('Retry-After', String(Math.ceil(limit.retryAfterMs / 1000)));
      return res.status(429).json({ error: 'Too many questions. Try again in a minute.' });
    }

    // Answers come from the stored balls of the match being played now.
    const balls = await Ball.find({ matchId: req.match._id, cycle: req.match.cycle }).sort({ seq: 1 }).lean();
    const { answer, source } = await answerQuestion({ question, facts: buildFacts(balls), llm });
    res.json({ answer, source });
  }));

  // --- simulate (admin only) ---
  // Body: { action, outcome?, commentary?, title? }
  //   action 'ball' (default)  bowl one ball now. Optional `outcome` forces
  //                            four | six | wicket | dot | single | wide, and
  //                            `commentary` replaces the commentary line.
  //   action 'start'           start (or resume) the automatic simulator
  //   action 'pause' | 'stop'  pause it (the demo match resumes by itself after a minute)
  //   action 'reset'           abandon this match and start a new one
  router.post('/:id/simulate', requireAuth, requireRole('admin'), wrap(async (req, res) => {
    const { id } = req.params;
    if (!MATCH_ID_PATTERN.test(id)) return res.status(400).json({ error: 'Invalid match id' });

    const body = req.body || {};
    const action = body.action ?? 'ball';
    if (!['ball', 'start', 'pause', 'stop', 'reset'].includes(action)) {
      return res.status(400).json({ error: 'action must be ball, start, pause, stop or reset' });
    }
    const outcome = body.outcome ?? null;
    if (outcome !== null && !Object.hasOwn(FORCED_OUTCOMES, outcome)) {
      return res.status(400).json({ error: `outcome must be one of: ${Object.keys(FORCED_OUTCOMES).join(', ')}` });
    }
    let commentary = null;
    if (body.commentary !== undefined && body.commentary !== null && body.commentary !== '') {
      if (typeof body.commentary !== 'string' || body.commentary.trim().length > MAX_COMMENTARY_LENGTH) {
        return res.status(400).json({ error: `commentary must be text of at most ${MAX_COMMENTARY_LENGTH} characters` });
      }
      commentary = body.commentary.trim() || null;
    }

    const engine = await registry.ensure(id, typeof body.title === 'string' ? body.title.slice(0, 80) : undefined);

    let ball = null;
    if (action === 'start') engine.start();
    if (action === 'pause' || action === 'stop') engine.pause();
    if (action === 'reset') await engine.reset();
    if (action === 'ball') {
      ball = await engine.tick({ outcome, commentary });
      if (!ball) return res.status(503).json({ error: 'Could not bowl a ball. Try again.' });
    }

    hub.broadcast(id, { type: 'simulator', running: engine.running });
    res.json({ ok: true, status: engine.running ? 'live' : 'paused', ball });
  }));

  return router;
}

module.exports = { createMatchesRouter };
