const test = require('node:test');
const assert = require('node:assert/strict');
const { emptyScore, applyBall, scoreFromBalls, oversText, runRate } = require('../../src/lib/scoreboard');

const legal = (runs, extra = {}) => ({ runs, extras: 0, legal: true, wicket: false, ...extra });
const wide = { runs: 0, extras: 1, legal: false, wicket: false };
const noBall = (runs) => ({ runs, extras: 1, legal: false, wicket: false });

test('overs text counts legal balls only', () => {
  assert.equal(oversText(0), '0.0');
  assert.equal(oversText(5), '0.5');
  assert.equal(oversText(6), '1.0');
  assert.equal(oversText(14), '2.2');
  assert.equal(oversText(120), '20.0');
});

test('run rate is runs per over, to 2 decimals, and 0 before any legal ball', () => {
  assert.equal(runRate(0, 0), 0);
  assert.equal(runRate(5, 0), 0);
  assert.equal(runRate(6, 6), 6);
  assert.equal(runRate(10, 7), 8.57);
});

test('a wide adds a run but not a ball', () => {
  const score = applyBall(emptyScore(), wide);
  assert.deepEqual(score, { runs: 1, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 });
});

test('a no-ball adds the extra plus bat runs, but not a ball', () => {
  const score = applyBall(emptyScore(), noBall(4));
  assert.equal(score.runs, 5);
  assert.equal(score.legalBalls, 0);
});

test('a full over with extras is scored to the ball', () => {
  const balls = [legal(1), wide, legal(4), legal(0, { wicket: true }), noBall(1), legal(6), legal(2), legal(0)];
  const score = scoreFromBalls(balls);
  assert.deepEqual(score, { runs: 16, wickets: 1, legalBalls: 6, overs: '1.0', runRate: 16 });
});

test('applyBall does not change the score it was given', () => {
  const before = emptyScore();
  applyBall(before, legal(4));
  assert.deepEqual(before, emptyScore());
});
