// The match engine: one per live match. On a timer it asks the simulator for
// the next ball, stores it, and broadcasts it. Everything slower than that
// (AI commentary, scoring predictions, innings summaries) runs afterwards
// without being awaited, so it can never delay the next ball.
const { Match, Ball, Prediction, PlayerCareer } = require('./models');
const { newMatchState, nextBall, currentPosition } = require('./lib/simulator');
const { templateCommentary, aiCommentary } = require('./lib/commentary');
const { BUCKETS, bucketForRuns, pointsFor } = require('./lib/predictions');
const { buildFacts } = require('./lib/stats');
const { isGrounded } = require('./lib/grounding');
const { winProbability } = require('./lib/winProbability');
const { TEAMS, TOURNAMENT } = require('./lib/teams');

const LEADERBOARD_SIZE = 50;
const HISTORY_SIZE = 6; // finished matches kept for the "Completed" row
const DEMO_PAUSE_MS = 60_000; // the demo match must stay live, so a pause ends by itself

async function getLeaderboard(matchId) {
  const rows = await Prediction.aggregate([
    { $match: { matchId, status: 'scored' } },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$points' },
        correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
        played: { $sum: 1 },
      },
    },
    { $sort: { points: -1, correct: -1, _id: 1 } },
    { $limit: LEADERBOARD_SIZE },
  ]);
  return rows.map((row, index) => ({
    rank: index + 1,
    userId: String(row._id),
    name: row.name,
    points: row.points,
    correct: row.correct,
    played: row.played,
  }));
}

class MatchEngine {
  constructor({ matchId, hub, llm, intervalMs }) {
    this.matchId = matchId;
    this.hub = hub;
    this.llm = llm;
    this.intervalMs = intervalMs;
    this.state = null; // simulator state for the current cycle
    this.cycle = 0;
    this.cycleStartSeq = 1;
    this.seq = 0; // seq of the last ball created
    this.unsaved = null; // a ball that failed to save and must be retried
    this.timer = null;
    this.resumeTimer = null;
    this.running = false;
    this.firstInnings = null; // { team, runs, wickets, overs } once innings 1 ends
    this.queue = Promise.resolve(); // makes ticks run one at a time
  }

  // Continue seq from the highest stored ball, then begin a fresh cycle.
  // After a restart we do not try to resume a half-played match.
  async init() {
    const lastBall = await Ball.findOne({ matchId: this.matchId }).sort({ seq: -1 }).lean();
    const match = await Match.findById(this.matchId).lean();
    this.seq = lastBall ? lastBall.seq : 0;
    this.cycle = match.cycle;
    await this.startNewCycle();
  }

  async startNewCycle() {
    this.cycle += 1;
    this.cycleStartSeq = this.seq + 1;
    this.state = newMatchState();
    this.firstInnings = null;
    await Match.updateOne(
      { _id: this.matchId },
      {
        $set: { cycle: this.cycle, cycleStartSeq: this.cycleStartSeq },
        $pull: { summaries: { cycle: { $lt: this.cycle - 1 } } },
      },
    );
    // Housekeeping so a match that loops for weeks fits in a free database:
    // keep the current and previous cycle, delete older balls.
    await Ball.deleteMany({ matchId: this.matchId, cycle: { $lt: this.cycle - 1 } });
    // Predictions left open by a cycle that never finished (server restart).
    await Prediction.updateMany(
      { matchId: this.matchId, status: 'open', cycle: { $lt: this.cycle } },
      { $set: { status: 'void' } },
    );
  }

  // Saves a ball. A duplicate-key error (code 11000) means an earlier attempt
  // did reach the database even though it reported a failure, so it is saved.
  async saveBall(doc) {
    try {
      await Ball.create(doc);
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }

  start() {
    clearTimeout(this.resumeTimer);
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      if (!this.running) return;
      const startedAt = Date.now();
      await this.tick();
      // Aim for a steady beat: subtract the time the tick itself took.
      const wait = Math.max(0, this.intervalMs - (Date.now() - startedAt));
      this.timer = setTimeout(loop, wait);
    };
    this.timer = setTimeout(loop, this.intervalMs);
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    clearTimeout(this.resumeTimer);
  }

  // Admin pause. The always-live demo match resumes by itself after a minute,
  // so a forgotten pause cannot leave the live link dead.
  pause() {
    this.stop();
    if (this.matchId === 'demo') {
      this.resumeTimer = setTimeout(() => this.start(), DEMO_PAUSE_MS);
      this.resumeTimer.unref();
    }
  }

  // Admin reset: abandon the current match and start a new one.
  reset() {
    this.queue = this.queue.then(async () => {
      this.unsaved = null;
      await this.startNewCycle();
      this.hub.broadcast(this.matchId, { type: 'reset', cycle: this.cycle });
    }).catch((error) => console.error(`[${this.matchId}] reset failed:`, error.message));
    return this.queue;
  }

  // Bowls one ball. Calls are queued so a manual admin ball and a timer ball
  // can never run at the same time and fight over `seq`.
  // `options` (admin only): { outcome: 'six', commentary: 'custom line' }.
  tick(options = {}) {
    this.queue = this.queue.then(() => this.bowlOneBall(options)).catch((error) => {
      console.error(`[${this.matchId}] tick failed:`, error.message);
      return null;
    });
    return this.queue;
  }

  async bowlOneBall({ outcome = null, commentary = null } = {}) {
    // If the last ball could not be saved (database blip), retry it first.
    // We never broadcast a ball that is not stored, or replay would have gaps.
    if (this.unsaved) {
      const pending = this.unsaved;
      await this.saveBall(pending.doc);
      this.unsaved = null;
      this.afterSave(pending.doc, pending.overEnd);
      return pending.doc;
    }

    if (this.state.done) await this.startNewCycle();

    const { ball, overEnd } = nextBall(this.state, Math.random, outcome);
    // Play the rest of the match 200 times to see how often the batting side wins.
    const odds = winProbability(this.state);
    ball.winChance = odds ? odds.batting : null;
    ball.projected = odds && ball.innings === this.state.innings ? odds.projected : null;
    this.seq += 1;
    const doc = {
      ...ball,
      matchId: this.matchId,
      seq: this.seq,
      cycle: this.cycle,
      // An admin's own line wins; otherwise start with the template.
      commentary: commentary || templateCommentary(ball),
      commentarySource: commentary ? 'admin' : 'template',
      ts: Date.now(),
    };

    this.unsaved = { doc, overEnd };
    await this.saveBall(doc); // store first...
    this.unsaved = null;
    this.afterSave(doc, overEnd); // ...then broadcast
    return doc;
  }

  afterSave(doc, overEnd) {
    this.hub.broadcast(this.matchId, { type: 'ball', ...doc });

    // Fire-and-forget: none of these may block the next ball.
    if (doc.commentarySource === 'template') this.upgradeCommentary(doc).catch(() => {});
    if (doc.inningsEnd) this.recordInningsEnd(doc).catch((e) => console.error('history failed:', e.message));
    if (overEnd) this.scoreOver(doc.cycle, overEnd).catch((e) => console.error('scoreOver failed:', e.message));
    if (doc.inningsEnd) this.summariseInnings(doc.cycle, doc.innings).catch((e) => console.error('summary failed:', e.message));
  }

  // Replace the template line with an AI line, if anyone is watching and the
  // AI line passes validation. Skipping when nobody watches saves LLM budget.
  async upgradeCommentary(doc) {
    if (!this.llm.enabled || this.hub.clientCount(this.matchId) === 0) return;
    const line = await aiCommentary(doc, this.llm);
    if (!line) return;
    await Ball.updateOne({ matchId: this.matchId, seq: doc.seq }, { $set: { commentary: line, commentarySource: 'ai' } });
    this.hub.broadcast(this.matchId, { type: 'commentary', seq: doc.seq, text: line, source: 'ai' });
  }

  // Remember the first innings; when the match ends, add it to the history
  // shown as "Completed" on the home page.
  async recordInningsEnd(doc) {
    const line = { team: doc.battingTeam, runs: doc.score.runs, wickets: doc.score.wickets, overs: doc.score.overs };
    if (!doc.matchEnd) {
      this.firstInnings = line;
      return;
    }
    const entry = { cycle: doc.cycle, result: doc.result, first: this.firstInnings, second: line, endedAt: new Date() };
    // The head-to-head record: which side won this one.
    const { winnerIdx } = this.state;
    const winnerField = winnerIdx === null ? 'record.ties' : winnerIdx === 0 ? 'record.home' : 'record.away';
    await Match.updateOne(
      { _id: this.matchId },
      { $push: { history: { $each: [entry], $slice: -HISTORY_SIZE } }, $inc: { [winnerField]: 1 } },
    );
    await this.updateCareers(doc.cycle);
  }

  // Add this match's figures to every player's career totals.
  async updateCareers(cycle) {
    const balls = await Ball.find({ matchId: this.matchId, cycle }).sort({ seq: 1 }).lean();
    const totals = new Map(); // player name -> what to add
    const entryFor = (name, team) => {
      if (!totals.has(name)) totals.set(name, { team, inc: { matches: 1 }, score: 0 });
      return totals.get(name);
    };
    for (const innings of buildFacts(balls).innings) {
      for (const batter of innings.batters) {
        const entry = entryFor(batter.name, innings.battingTeam);
        Object.assign(entry.inc, { runs: batter.runs, ballsFaced: batter.balls, fours: batter.fours, sixes: batter.sixes, outs: batter.out ? 1 : 0 });
        entry.score = batter.runs;
      }
      for (const bowler of innings.bowlers) {
        const entry = entryFor(bowler.name, innings.bowlingTeam);
        Object.assign(entry.inc, { ballsBowled: bowler.legalBalls, runsConceded: bowler.runs, wickets: bowler.wickets });
      }
    }
    if (totals.size === 0) return;
    await PlayerCareer.bulkWrite([...totals].map(([name, entry]) => ({
      updateOne: {
        filter: { _id: name },
        update: { $set: { team: entry.team }, $inc: entry.inc, $max: { highScore: entry.score } },
        upsert: true,
      },
    })));
  }

  // How many fans picked each bucket for one over of the current match.
  async predictionCounts(innings, over) {
    const rows = await Prediction.aggregate([
      { $match: { matchId: this.matchId, cycle: this.cycle, innings, over } },
      { $group: { _id: '$bucket', count: { $sum: 1 } } },
    ]);
    const counts = Object.fromEntries(BUCKETS.map((bucket) => [bucket, 0]));
    for (const row of rows) counts[row._id] = row.count;
    return counts;
  }

  // Score every open prediction for an over that just ended.
  async scoreOver(cycle, { innings, over, runs }) {
    const filter = { matchId: this.matchId, cycle, innings, over, status: 'open' };
    const predictions = await Prediction.find(filter).select('bucket').lean();
    if (predictions.length > 0) {
      await Prediction.bulkWrite(predictions.map((p) => ({
        updateOne: {
          filter: { _id: p._id, status: 'open' }, // "status: open" makes scoring safe to repeat
          update: { $set: { status: 'scored', actualRuns: runs, points: pointsFor(p.bucket, runs) } },
        },
      })));
    }
    this.hub.broadcast(this.matchId, { type: 'over', innings, over, runs, bucket: bucketForRuns(runs) });
    if (predictions.length > 0) {
      this.hub.broadcast(this.matchId, { type: 'leaderboard', leaderboard: await getLeaderboard(this.matchId) });
    }
  }

  // Good-to-have G2: a short summary with 3 highlights when an innings ends.
  // The highlights come straight from the data; the AI only writes the prose.
  async summariseInnings(cycle, inningsNumber) {
    const balls = await Ball.find({ matchId: this.matchId, cycle, innings: inningsNumber }).sort({ seq: 1 }).lean();
    const inn = buildFacts(balls).innings[0];
    if (!inn) return;

    const highlights = [];
    if (inn.topScorer) highlights.push(`${inn.topScorer.name} top-scored with ${inn.topScorer.runs} off ${inn.topScorer.balls} balls`);
    highlights.push(inn.bestBowler
      ? `${inn.bestBowler.name} took ${inn.bestBowler.wickets} for ${inn.bestBowler.runs}`
      : `${inn.fours} fours and ${inn.sixes} sixes were hit`);
    if (inn.biggestOver) highlights.push(`Over ${inn.biggestOver.over} was the biggest, going for ${inn.biggestOver.runs} runs`);

    let text = `${inn.battingTeam} finished on ${inn.runs}/${inn.wickets} in ${inn.overs} overs.`;
    let source = 'template';
    if (this.llm.enabled) {
      const facts = { score: text, highlights };
      const reply = await this.llm.chat({
        kind: 'background',
        system: 'Write a two-sentence cricket innings summary using ONLY the JSON given. Do not add any number or name that is not in it.',
        user: JSON.stringify(facts),
        maxTokens: 90,
        timeoutMs: 6000,
      });
      if (reply && reply.length <= 400 && isGrounded(reply, facts)) {
        text = reply;
        source = 'ai';
      }
    }

    const summary = { cycle, innings: inningsNumber, text, highlights, source };
    await Match.updateOne({ _id: this.matchId }, { $push: { summaries: summary } });
    this.hub.broadcast(this.matchId, { type: 'summary', ...summary });
  }

  position() {
    return currentPosition(this.state);
  }

  // What a client needs to draw the scoreboard before any ball arrives.
  snapshot() {
    const { state } = this;
    return {
      cycle: this.cycle,
      cycleStartSeq: this.cycleStartSeq,
      lastSeq: this.seq,
      startedOver: state.inn.startedOver,
      running: this.running,
      teamInfo: TEAMS.map((team) => ({ name: team.name, short: team.short, color: team.color })),
      tournament: TOURNAMENT,
      innings: state.innings,
      battingTeam: TEAMS[state.inn.battingIdx].name,
      bowlingTeam: TEAMS[1 - state.inn.battingIdx].name,
      score: state.target ? { ...state.inn.score, target: state.target } : { ...state.inn.score },
      result: state.result,
    };
  }
}

module.exports = { MatchEngine, getLeaderboard };
