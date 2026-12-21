const test = require('node:test');
const assert = require('node:assert/strict');
const { newMatchState, nextBall } = require('../../src/lib/simulator');
const { winProbability } = require('../../src/lib/winProbability');

function seededRng(seed) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

// Plays the first innings, then sets up a chase with the given target.
function chaseState(target) {
  const state = newMatchState();
  const rng = seededRng(5);
  while (state.innings === 1) nextBall(state, rng);
  state.target = target;
  return state;
}

test('a chase needing 1 run from 120 balls is almost certain', () => {
  const odds = winProbability(chaseState(1), 100, seededRng(9));
  assert.ok(odds.batting >= 98, `got ${odds.batting}`);
});

test('a chase needing 400 runs is almost impossible', () => {
  const odds = winProbability(chaseState(400), 100, seededRng(9));
  assert.ok(odds.batting <= 2, `got ${odds.batting}`);
});

test('at the very start the two sides are roughly even and a total is projected', () => {
  const odds = winProbability(newMatchState(), 300, seededRng(3));
  assert.ok(odds.batting >= 35 && odds.batting <= 65, `got ${odds.batting}`);
  assert.ok(odds.projected > 80 && odds.projected < 260, `got ${odds.projected}`);
});

test('it never changes the real match state and returns null once the match is over', () => {
  const state = newMatchState();
  const before = JSON.stringify(state);
  winProbability(state, 20, seededRng(1));
  assert.equal(JSON.stringify(state), before);
  const rng = seededRng(2);
  while (!state.done) nextBall(state, rng);
  assert.equal(winProbability(state), null);
});
