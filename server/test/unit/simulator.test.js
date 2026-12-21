const test = require('node:test');
const assert = require('node:assert/strict');
const { newMatchState, nextBall, currentPosition, FORCED_OUTCOMES } = require('../../src/lib/simulator');
const { scoreFromBalls } = require('../../src/lib/scoreboard');

// A small seeded random generator so every test run plays the same match.
function seededRng(seed) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

function playMatch(seed, maxOvers = 20) {
  const state = newMatchState(maxOvers);
  const rng = seededRng(seed);
  const balls = [];
  const overEnds = [];
  while (!state.done) {
    const { ball, overEnd } = nextBall(state, rng);
    balls.push(ball);
    if (overEnd) overEnds.push(overEnd);
    assert.ok(balls.length < 1000, 'match should end');
  }
  return { state, balls, overEnds };
}

test('the score on every ball equals the score recomputed from all balls so far', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const { balls } = playMatch(seed);
    for (const innings of [1, 2]) {
      const inningsBalls = balls.filter((b) => b.innings === innings);
      inningsBalls.forEach((ball, index) => {
        const expected = scoreFromBalls(inningsBalls.slice(0, index + 1));
        const { target, ...score } = ball.score;
        assert.deepEqual(score, expected);
      });
    }
  }
});

test('every complete over has exactly 6 legal balls and overs never exceed the limit', () => {
  for (const seed of [11, 12, 13]) {
    const { balls, overEnds } = playMatch(seed);
    for (const end of overEnds.filter((o) => !o.partial)) {
      const inOver = balls.filter((b) => b.innings === end.innings && b.over === end.over);
      assert.equal(inOver.filter((b) => b.legal).length, 6);
      assert.equal(inOver.reduce((sum, b) => sum + b.runs + b.extras, 0), end.runs);
    }
    assert.ok(balls.every((b) => b.over >= 1 && b.over <= 20));
    assert.ok(balls.every((b) => b.ball >= 1 && b.ball <= 6));
  }
});

test('an innings ends at 10 wickets, the over limit, or when the target is chased', () => {
  for (const seed of [21, 22, 23, 24, 25, 26]) {
    const { balls, state } = playMatch(seed);
    const firstEnd = balls.find((b) => b.innings === 1 && b.inningsEnd);
    assert.ok(firstEnd.score.wickets === 10 || firstEnd.score.legalBalls === 120);
    assert.equal(state.target, firstEnd.score.runs + 1);

    const last = balls[balls.length - 1];
    assert.equal(last.matchEnd, true);
    assert.equal(last.result, state.result);
    assert.ok(last.score.wickets === 10 || last.score.legalBalls === 120 || last.score.runs >= state.target);
    assert.equal(balls.filter((b) => b.inningsEnd).length, 2);
  }
});

test('every over that is started also ends, so every prediction gets scored', () => {
  const { balls, overEnds } = playMatch(31);
  const started = new Set(balls.map((b) => `${b.innings}-${b.over}`));
  const ended = new Set(overEnds.map((o) => `${o.innings}-${o.over}`));
  assert.deepEqual(ended, started);
});

test('the same bowler never bowls two overs in a row and the batters differ', () => {
  const { balls } = playMatch(41);
  for (const innings of [1, 2]) {
    const bowlerByOver = new Map(balls.filter((b) => b.innings === innings).map((b) => [b.over, b.bowler]));
    for (const [over, bowler] of bowlerByOver) {
      if (bowlerByOver.has(over + 1)) assert.notEqual(bowlerByOver.get(over + 1), bowler);
    }
  }
  assert.ok(balls.every((b) => b.batter !== b.nonStriker && b.batter && b.bowler));
});

test('currentPosition tracks the started over and locks everything at the end', () => {
  const state = newMatchState(2);
  assert.deepEqual(currentPosition(state), { innings: 1, startedOver: 0 });
  nextBall(state, seededRng(1));
  assert.deepEqual(currentPosition(state), { innings: 1, startedOver: 1 });
  const rng = seededRng(2);
  while (!state.done) nextBall(state, rng);
  assert.deepEqual(currentPosition(state), { innings: 3, startedOver: 0 });
  assert.throws(() => nextBall(state, rng), /over/);
});

test('an admin can force the outcome of a ball', () => {
  const state = newMatchState();
  const rng = seededRng(7);
  assert.equal(nextBall(state, rng, 'four').ball.runs, 4);
  assert.equal(nextBall(state, rng, 'six').ball.runs, 6);
  const wicket = nextBall(state, rng, 'wicket').ball;
  assert.equal(wicket.wicket, true);
  assert.ok(wicket.wicketKind);
  const wide = nextBall(state, rng, 'wide').ball;
  assert.equal(wide.legal, false);
  assert.equal(wide.extras, 1);
  assert.deepEqual(state.inn.score, { runs: 11, wickets: 1, legalBalls: 3, overs: '0.3', runRate: 22 });
  assert.deepEqual(Object.keys(FORCED_OUTCOMES).sort(), ['dot', 'four', 'single', 'six', 'wicket', 'wide']);
});

test('scoring shots have a direction between 0 and 359; other balls have none', () => {
  const { balls } = playMatch(51);
  for (const ball of balls) {
    if (ball.runs > 0) assert.ok(Number.isInteger(ball.angle) && ball.angle >= 0 && ball.angle < 360);
    else assert.equal(ball.angle, null);
  }
});

test('the simulator records who won', () => {
  for (const seed of [61, 62, 63, 64]) {
    const { state } = playMatch(seed);
    if (state.result === 'Match tied') assert.equal(state.winnerIdx, null);
    else assert.ok(state.result.startsWith(['Royals', 'Titans'][state.winnerIdx]));
  }
});
