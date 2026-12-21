// All live match data in one reducer. Every WebSocket message becomes an action.

export const initialMatchState = {
  cycle: null, // which run of the looping demo match we are showing
  balls: [], // balls of the current cycle, oldest first
  lastSeq: 0,
  chat: [],
  leaderboard: [],
  summaries: [],
  overResult: null, // { innings, over, runs, bucket } of the last finished over
  predictionStats: {}, // "innings-over" -> { '0-5': n, '6-10': n, '11+': n }
  flash: null, // { kind: 'four' | 'six' | 'wicket', seq } for the score animation
  simulatorRunning: null, // null until the server tells us
};

const FLASH_MAX_AGE_MS = 4000; // replayed (old) balls must not flash

export function matchReducer(state, action) {
  switch (action.type) {
    case 'ball': {
      const ball = action;
      if (ball.seq <= state.lastSeq) return state; // duplicate: ignore
      const sameMatch = ball.cycle === state.cycle;
      const kind = chipKind(ball);
      const isFresh = Date.now() - ball.ts < FLASH_MAX_AGE_MS;
      const flashes = isFresh && (kind === 'four' || kind === 'six' || kind === 'wicket');
      return {
        ...state,
        cycle: ball.cycle,
        // A ball from a new cycle means a new match started: clear the old feed.
        balls: sameMatch ? [...state.balls, ball] : [ball],
        summaries: sameMatch ? state.summaries : [],
        overResult: sameMatch ? state.overResult : null,
        predictionStats: sameMatch ? state.predictionStats : {},
        lastSeq: ball.seq,
        flash: flashes ? { kind, seq: ball.seq } : state.flash,
      };
    }
    case 'reset': // an admin restarted the match
      return { ...state, cycle: action.cycle, balls: [], summaries: [], overResult: null, predictionStats: {}, flash: null };
    case 'commentary':
      return {
        ...state,
        balls: state.balls.map((ball) => (
          ball.seq === action.seq ? { ...ball, commentary: action.text, commentarySource: action.source } : ball
        )),
      };
    case 'chat':
      if (state.chat.some((message) => message.id === action.message.id)) return state;
      return { ...state, chat: [...state.chat, action.message].slice(-100) };
    case 'chatHistory':
      return { ...state, chat: action.messages };
    case 'leaderboard':
      return { ...state, leaderboard: action.leaderboard };
    case 'over':
      return { ...state, overResult: { innings: action.innings, over: action.over, runs: action.runs, bucket: action.bucket } };
    case 'predictionStats':
      return { ...state, predictionStats: { ...state.predictionStats, [`${action.innings}-${action.over}`]: action.counts } };
    case 'simulator':
      return { ...state, simulatorRunning: action.running };
    case 'summary':
      if (action.cycle !== state.cycle && state.cycle !== null) return state;
      return { ...state, summaries: [...state.summaries.filter((s) => s.innings !== action.innings), action] };
    case 'summaries':
      return { ...state, summaries: action.summaries };
    default:
      return state; // unknown message types (e.g. pong) are ignored
  }
}

// Which over can a fan predict right now? Returns { innings, over } or null.
// `last` is the latest ball; `snapshot` is the match as loaded over HTTP.
export function nextPredictableOver(last, snapshot, maxOvers = 20) {
  if (!last) {
    if (!snapshot || snapshot.result) return null;
    const over = (snapshot.startedOver || 0) + 1;
    if (over <= maxOvers) return { innings: snapshot.innings, over };
    return snapshot.innings === 1 ? { innings: 2, over: 1 } : null;
  }
  if (last.matchEnd) return null;
  if (last.inningsEnd) return { innings: last.innings + 1, over: 1 };
  if (last.over + 1 <= maxOvers) return { innings: last.innings, over: last.over + 1 };
  return last.innings === 1 ? { innings: 2, over: 1 } : null;
}

// Batting and bowling figures for one innings, worked out from its balls.
function collect(inningsBalls) {
  const batters = new Map(); // name -> { name, runs, balls, fours, sixes, out, how }
  const bowlers = new Map(); // name -> { name, legalBalls, runs, wickets }
  let extras = 0;

  for (const ball of inningsBalls) {
    if (!batters.has(ball.batter)) batters.set(ball.batter, { name: ball.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, how: 'not out' });
    const batter = batters.get(ball.batter);
    batter.runs += ball.runs;
    if (ball.extraType !== 'wide') batter.balls += 1; // a wide is not a ball faced
    if (ball.runs === 4) batter.fours += 1;
    if (ball.runs === 6) batter.sixes += 1;
    if (ball.wicket) {
      batter.out = true;
      batter.how = ball.wicketKind === 'run out' ? 'run out' : `${ball.wicketKind}, bowler ${ball.bowler}`;
    }

    if (!bowlers.has(ball.bowler)) bowlers.set(ball.bowler, { name: ball.bowler, legalBalls: 0, runs: 0, wickets: 0 });
    const bowler = bowlers.get(ball.bowler);
    if (ball.legal) bowler.legalBalls += 1;
    // Byes and leg-byes are not charged to the bowler; wides and no-balls are.
    bowler.runs += ball.runs + (ball.extraType === 'wide' || ball.extraType === 'noball' ? ball.extras : 0);
    if (ball.wicket && ball.wicketKind !== 'run out') bowler.wickets += 1;
    extras += ball.extras;
  }

  return {
    batters: [...batters.values()],
    bowlers: [...bowlers.values()].map((b) => ({ ...b, overs: `${Math.floor(b.legalBalls / 6)}.${b.legalBalls % 6}` })),
    extras,
  };
}

// Figures for the innings being played. Returns null before the first ball.
export function liveStats(balls) {
  const last = balls[balls.length - 1];
  if (!last) return null;
  const { batters, bowlers } = collect(balls.filter((ball) => ball.innings === last.innings));

  const blank = (name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
  const atCrease = [last.batter, last.nonStriker]
    .map((name) => batters.find((batter) => batter.name === name) || blank(name))
    .filter((batter) => !batter.out);
  const lastWicket = [...balls].reverse().find((ball) => ball.innings === last.innings && ball.wicket) || null;

  return {
    atCrease, // one or two batters still in
    lastFaced: last.batter,
    bowler: bowlers.find((b) => b.name === last.bowler),
    topBatter: [...batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null,
    topBowler: [...bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null,
    lastSix: balls.filter((ball) => ball.innings === last.innings).slice(-8),
    lastWicket,
  };
}

// One scorecard per innings played so far, for the Scorecard tab.
export function scorecards(balls) {
  const inningsNumbers = [...new Set(balls.map((ball) => ball.innings))].sort();
  return inningsNumbers.map((innings) => {
    const inningsBalls = balls.filter((ball) => ball.innings === innings);
    const last = inningsBalls[inningsBalls.length - 1];
    return { innings, battingTeam: last.battingTeam, bowlingTeam: last.bowlingTeam, score: last.score, ...collect(inningsBalls) };
  });
}

// Extra numbers for the score header, worked out from the innings being played.
// `projected` and `winChance` are simple estimates from the run rate, the
// wickets in hand and the balls left; they are labelled as estimates on screen.
export function matchInsights(balls, maxOvers = 20) {
  const last = balls[balls.length - 1];
  if (!last) return null;
  const innings = balls.filter((ball) => ball.innings === last.innings);
  const { runs, wickets, legalBalls, target } = last.score;
  const ballsLeft = Math.max(0, maxOvers * 6 - legalBalls);
  const wicketsLeft = 10 - wickets;

  // Runs added since the last wicket fell.
  let partnership = 0;
  for (const ball of innings) {
    partnership = ball.wicket ? 0 : partnership + ball.runs + ball.extras;
  }

  // Projected total: current pace blended with a typical pace, scaled down as wickets fall.
  const perBall = legalBalls > 0 ? runs / legalBalls : 0;
  const pace = 0.6 * perBall + 0.4 * 1.4;
  const projected = Math.round(runs + ballsLeft * pace * (0.5 + 0.05 * wicketsLeft));

  // Chance (5-95%) that the batting side wins.
  let chance;
  if (target) {
    const needed = target - runs;
    if (needed <= 0) chance = 1;
    else if (ballsLeft <= 0 || wicketsLeft <= 0) chance = 0;
    else {
      const expected = ballsLeft * 1.38 * (0.45 + 0.055 * wicketsLeft);
      chance = 1 / (1 + Math.exp(-(expected - needed) / 14));
    }
  } else {
    chance = 0.5 + (projected - 168) / 220;
  }
  const estimate = last.matchEnd ? null : Math.round(Math.min(0.95, Math.max(0.05, chance)) * 100);

  // The server sends a better number with each ball: it plays the rest of the
  // match 200 times and counts the wins. The formula above is only the
  // fallback for balls that arrived without it.
  const simulated = typeof last.winChance === 'number';
  return {
    extras: innings.reduce((sum, ball) => sum + ball.extras, 0),
    partnership,
    projected: typeof last.projected === 'number' ? last.projected : projected,
    winChance: last.matchEnd ? null : simulated ? last.winChance : estimate,
    winChanceSource: simulated ? 'simulation' : 'estimate',
  };
}

// The running total after each over, for the "worm" chart that compares the
// two innings. Returns [{ innings, battingTeam, points: [{ over, runs }] }],
// where over 0 is the start (0 runs) and a part-bowled over counts as a fraction.
export function wormLines(balls) {
  const lines = new Map();
  for (const ball of balls) {
    if (!lines.has(ball.innings)) lines.set(ball.innings, { innings: ball.innings, battingTeam: ball.battingTeam, points: [{ over: 0, runs: 0 }] });
    const { points } = lines.get(ball.innings);
    const over = ball.score.legalBalls / 6; // e.g. 14 legal balls -> over 2.33
    const lastPoint = points[points.length - 1];
    if (lastPoint.over === over) lastPoint.runs = ball.score.runs; // a wide: same place, more runs
    else points.push({ over, runs: ball.score.runs });
  }
  return [...lines.values()];
}

// Runs and wickets in each over of each innings, for the "runs per over" chart.
// Returns [{ innings, battingTeam, overs: [{ over, runs, wickets }] }].
export function oversByInnings(balls) {
  const byInnings = new Map();
  for (const ball of balls) {
    if (!byInnings.has(ball.innings)) byInnings.set(ball.innings, { innings: ball.innings, battingTeam: ball.battingTeam, overs: new Map() });
    const { overs } = byInnings.get(ball.innings);
    if (!overs.has(ball.over)) overs.set(ball.over, { over: ball.over, runs: 0, wickets: 0 });
    const entry = overs.get(ball.over);
    entry.runs += ball.runs + ball.extras;
    if (ball.wicket) entry.wickets += 1;
  }
  return [...byInnings.values()].map((entry) => ({ ...entry, overs: [...entry.overs.values()] }));
}

// The balls worth replaying: wickets, sixes and fours, newest first.
export function keyMoments(balls) {
  return balls.filter((ball) => ball.wicket || ball.runs === 4 || ball.runs === 6).reverse();
}

// The score both teams have, for the two rows at the top of the match centre.
// Returns [{ team, score | null }] with the batting-first team first.
export function teamScores(balls, match) {
  const cards = scorecards(balls);
  if (cards.length === 0) {
    return [
      { team: match.battingTeam, score: match.score, batting: true },
      { team: match.bowlingTeam, score: null, batting: false },
    ];
  }
  const first = cards[0];
  const second = cards[1];
  return [
    { team: first.battingTeam, score: first.score, batting: !second },
    { team: first.bowlingTeam, score: second ? second.score : null, batting: Boolean(second) },
  ];
}

// Short label for a ball bubble: "W", "4", "wd", "0" ...
export function ballChip(ball) {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return 'wd';
  if (ball.extraType === 'noball') return ball.runs ? `nb+${ball.runs}` : 'nb';
  if (ball.extraType === 'bye') return 'b';
  if (ball.extraType === 'legbye') return 'lb';
  return String(ball.runs);
}

// The same thing in words, for screen readers.
export function ballChipLabel(ball) {
  if (ball.wicket) return 'wicket';
  if (ball.extraType === 'wide') return 'wide';
  if (ball.extraType === 'noball') return ball.runs ? `no ball plus ${ball.runs}` : 'no ball';
  if (ball.extraType === 'bye') return 'bye';
  if (ball.extraType === 'legbye') return 'leg bye';
  if (ball.runs === 0) return 'no run';
  return ball.runs === 1 ? '1 run' : `${ball.runs} runs`;
}

export function chipKind(ball) {
  if (ball.wicket) return 'wicket';
  if (ball.runs === 6) return 'six';
  if (ball.runs === 4) return 'four';
  if (ball.extraType) return 'extra';
  return 'plain';
}

// Required run rate for a chase, or null when there is no target.
export function requiredRate(score, maxOvers = 20) {
  if (!score || !score.target) return null;
  const ballsLeft = maxOvers * 6 - score.legalBalls;
  const runsLeft = Math.max(0, score.target - score.runs);
  if (ballsLeft <= 0) return null;
  return { runsLeft, ballsLeft, rate: Math.round(((runsLeft * 6) / ballsLeft) * 100) / 100 };
}
