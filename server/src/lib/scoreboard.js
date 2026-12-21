// Pure scoreboard maths. No database, no I/O, so it is easy to unit test.
//
// A "ball" here is one delivery:
//   runs    runs off the bat
//   extras  runs from wides, no-balls, byes and leg-byes
//   legal   false for wides and no-balls (they do not count towards the over)
//   wicket  true when a batter is out

function emptyScore() {
  return { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 };
}

// 14 legal balls -> "2.2" (two full overs and two balls).
function oversText(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

// Runs per over, rounded to 2 decimals. Uses legal balls only.
function runRate(runs, legalBalls) {
  if (legalBalls === 0) return 0;
  return Math.round(((runs * 6) / legalBalls) * 100) / 100;
}

// Returns a NEW score with one delivery added (does not mutate the input).
function applyBall(score, ball) {
  const runs = score.runs + ball.runs + ball.extras;
  const wickets = score.wickets + (ball.wicket ? 1 : 0);
  const legalBalls = score.legalBalls + (ball.legal ? 1 : 0);
  return {
    runs,
    wickets,
    legalBalls,
    overs: oversText(legalBalls),
    runRate: runRate(runs, legalBalls),
  };
}

function scoreFromBalls(balls) {
  return balls.reduce(applyBall, emptyScore());
}

module.exports = { emptyScore, oversText, runRate, applyBall, scoreFromBalls };
