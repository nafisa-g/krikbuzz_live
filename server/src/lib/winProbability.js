// Win probability by simulation ("Monte Carlo").
//
// We have no archive of real matches to train a model on, but we do have the
// exact rules this match is played by: the simulator. So to ask "how likely
// is the batting side to win from here?", we copy the current match state,
// play the rest of the match many times with fresh random numbers, and count
// how often the batting side wins. More runs give a steadier answer and cost
// more time; 200 takes a few milliseconds.
const { nextBall } = require('./simulator');

const DEFAULT_RUNS = 200;

// Returns { batting, projected }:
//   batting    chance (0-100) that the side batting NOW wins the match
//   projected  average final total of the current innings across the runs
function winProbability(state, runs = DEFAULT_RUNS, rng = Math.random) {
  if (state.done) return null;
  const battingNow = state.inn.battingIdx;
  const inningsNow = state.innings;
  let wins = 0;
  let totalRuns = 0;

  for (let i = 0; i < runs; i += 1) {
    const copy = structuredClone(state); // never touch the real match
    let inningsTotal = copy.inn.score.runs;
    while (!copy.done) {
      const { ball } = nextBall(copy, rng);
      if (ball.innings === inningsNow) inningsTotal = ball.score.runs;
    }
    totalRuns += inningsTotal;
    if (copy.winnerIdx === battingNow) wins += 1;
    else if (copy.winnerIdx === null) wins += 0.5; // a tie counts as half a win
  }

  return {
    batting: Math.round((wins / runs) * 100),
    projected: Math.round(totalRuns / runs),
  };
}

module.exports = { winProbability };
