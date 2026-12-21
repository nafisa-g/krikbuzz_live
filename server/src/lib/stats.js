// Turns the stored balls of one match into a "facts" object.
// Ask the match and the innings summary only ever see these facts, which is
// how we stop the AI from inventing numbers: every number it may use is here.
const { oversText, runRate } = require('./scoreboard');

function emptyInnings(ball) {
  return {
    innings: ball.innings,
    battingTeam: ball.battingTeam,
    bowlingTeam: ball.bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    fours: 0,
    sixes: 0,
    batters: new Map(), // name -> { name, runs, balls, fours, sixes, out }
    bowlers: new Map(), // name -> { name, legalBalls, runs, wickets }
    overs: new Map(), // over number -> runs in that over
    lastWicket: null,
    lastBall: null,
  };
}

function getOrCreate(map, name, create) {
  if (!map.has(name)) map.set(name, create());
  return map.get(name);
}

function addBall(inn, ball) {
  inn.runs += ball.runs + ball.extras;
  inn.extras += ball.extras;
  if (ball.legal) inn.legalBalls += 1;
  inn.overs.set(ball.over, (inn.overs.get(ball.over) || 0) + ball.runs + ball.extras);

  const batter = getOrCreate(inn.batters, ball.batter, () => (
    { name: ball.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }
  ));
  batter.runs += ball.runs;
  if (ball.extraType !== 'wide') batter.balls += 1; // a wide is not a ball faced
  if (ball.runs === 4) { batter.fours += 1; inn.fours += 1; }
  if (ball.runs === 6) { batter.sixes += 1; inn.sixes += 1; }

  const bowler = getOrCreate(inn.bowlers, ball.bowler, () => (
    { name: ball.bowler, legalBalls: 0, runs: 0, wickets: 0 }
  ));
  if (ball.legal) bowler.legalBalls += 1;
  // Byes and leg-byes are not charged to the bowler; wides and no-balls are.
  const chargedExtras = ball.extraType === 'wide' || ball.extraType === 'noball' ? ball.extras : 0;
  bowler.runs += ball.runs + chargedExtras;

  if (ball.wicket) {
    inn.wickets += 1;
    batter.out = true;
    if (ball.wicketKind !== 'run out') bowler.wickets += 1; // run outs are not the bowler's
    inn.lastWicket = {
      batter: ball.dismissed,
      kind: ball.wicketKind,
      bowler: ball.bowler,
      at: `${ball.over - 1}.${ball.ball}`,
    };
  }
  inn.lastBall = { batter: ball.batter, nonStriker: ball.nonStriker, bowler: ball.bowler };
}

// Most runs wins; on a tie, fewer balls faced.
function topScorer(batters) {
  return [...batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;
}

// Most wickets wins; on a tie, fewer runs conceded.
function bestBowler(bowlers) {
  const best = [...bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  return best && best.wickets > 0 ? best : null;
}

function finishInnings(inn) {
  const batters = [...inn.batters.values()];
  const bowlers = [...inn.bowlers.values()].map((b) => (
    { name: b.name, overs: oversText(b.legalBalls), legalBalls: b.legalBalls, runs: b.runs, wickets: b.wickets }
  ));
  let biggestOver = null;
  for (const [over, runs] of inn.overs) {
    if (!biggestOver || runs > biggestOver.runs) biggestOver = { over, runs };
  }
  return {
    innings: inn.innings,
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: oversText(inn.legalBalls),
    legalBalls: inn.legalBalls,
    runRate: runRate(inn.runs, inn.legalBalls),
    extras: inn.extras,
    fours: inn.fours,
    sixes: inn.sixes,
    batters,
    bowlers,
    topScorer: topScorer(batters),
    bestBowler: bestBowler(bowlers),
    biggestOver,
    overRuns: [...inn.overs].map(([over, runs]) => ({ over, runs })),
    lastWicket: inn.lastWicket,
    lastBall: inn.lastBall,
  };
}

// `balls` must be the balls of ONE match cycle, in seq order.
function buildFacts(balls, maxOvers = 20) {
  const byInnings = new Map();
  for (const ball of balls) {
    const inn = getOrCreate(byInnings, ball.innings, () => emptyInnings(ball));
    addBall(inn, ball);
  }
  const innings = [...byInnings.values()].sort((a, b) => a.innings - b.innings).map(finishInnings);
  const facts = { ballsBowled: balls.length, innings, chase: null, result: null };

  const first = innings.find((i) => i.innings === 1);
  const second = innings.find((i) => i.innings === 2);
  if (first && second) {
    const target = first.runs + 1;
    const runsNeeded = Math.max(0, target - second.runs);
    const ballsRemaining = maxOvers * 6 - second.legalBalls;
    facts.chase = {
      target,
      runsNeeded,
      ballsRemaining,
      requiredRunRate: ballsRemaining > 0 ? runRate(runsNeeded, ballsRemaining) : 0,
    };
  }
  const last = balls[balls.length - 1];
  if (last && last.matchEnd) facts.result = last.result;
  return facts;
}

module.exports = { buildFacts };
