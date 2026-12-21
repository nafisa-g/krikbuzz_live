// The ball simulator: pure cricket logic with no database and no timers.
// The engine (engine.js) calls nextBall() on a timer and stores the result.
//
// Over numbers are 1-based: the first over of an innings is over 1.
const { emptyScore, applyBall } = require('./scoreboard');
const { TEAMS, FIRST_BOWLER_INDEX, BOWLER_COUNT } = require('./teams');

// [outcome, weight]. Weights add up to 100, so each is a percentage.
const OUTCOMES = [
  ['dot', 34], ['1', 30], ['2', 7], ['3', 1], ['4', 11], ['6', 5],
  ['wicket', 5], ['wide', 4], ['noball', 1], ['bye', 1], ['legbye', 1],
];
const TOTAL_WEIGHT = OUTCOMES.reduce((sum, [, weight]) => sum + weight, 0);
const WICKET_KINDS = ['bowled', 'caught', 'lbw', 'stumped', 'run out'];
const NOBALL_BAT_RUNS = [0, 0, 1, 4];

function pickOutcome(rng) {
  let roll = rng() * TOTAL_WEIGHT;
  for (const [name, weight] of OUTCOMES) {
    roll -= weight;
    if (roll < 0) return name;
  }
  return 'dot';
}

function pickFrom(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

function newInnings(battingIdx) {
  return {
    battingIdx,
    score: emptyScore(),
    striker: 0, // index into the batting team's players
    nonStriker: 1,
    nextBatter: 2,
    bowler: 0, // 0..4, offset by FIRST_BOWLER_INDEX
    over: 1, // the over being bowled now
    legalInOver: 0, // legal balls bowled so far in this over
    overRuns: 0, // runs scored so far in this over
    startedOver: 0, // highest over in which a ball has been bowled (0 = none)
  };
}

function newMatchState(maxOvers = 20) {
  return {
    maxOvers,
    innings: 1,
    inn: newInnings(0),
    target: null, // set when the first innings ends
    done: false,
    result: null,
    winnerIdx: null, // index into TEAMS of the winner; stays null for a tie
  };
}

// Where the match is right now, used to lock predictions.
// A finished match reports innings 3, which locks every over.
function currentPosition(state) {
  if (state.done) return { innings: 3, startedOver: 0 };
  return { innings: state.innings, startedOver: state.inn.startedOver };
}

function swapStrike(inn) {
  [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
}

// Outcomes an admin may force from the control panel, by friendly name.
const FORCED_OUTCOMES = { four: '4', six: '6', wicket: 'wicket', dot: 'dot', single: '1', wide: 'wide' };

// Bowls one delivery. Mutates `state` and returns:
//   ball     the delivery, including the score after it
//   overEnd  { innings, over, runs, partial } when an over finished, else null
// `forced` (optional) is a key of FORCED_OUTCOMES; otherwise the outcome is random.
function nextBall(state, rng = Math.random, forced = null) {
  if (state.done) throw new Error('The match is over');

  const inn = state.inn;
  const batting = TEAMS[inn.battingIdx];
  const bowling = TEAMS[1 - inn.battingIdx];

  const ball = {
    innings: state.innings,
    over: inn.over,
    ball: inn.legalInOver + 1, // which legal ball of the over this is (or replaces)
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    batter: batting.players[inn.striker],
    nonStriker: batting.players[inn.nonStriker],
    bowler: bowling.players[FIRST_BOWLER_INDEX + inn.bowler],
    runs: 0,
    extras: 0,
    extraType: null,
    legal: true,
    wicket: false,
    wicketKind: null,
    dismissed: null,
    angle: null, // direction of the shot in degrees (0-359), when the bat scores runs
  };

  const outcome = forced ? FORCED_OUTCOMES[forced] : pickOutcome(rng);
  switch (outcome) {
    case 'wicket':
      ball.wicket = true;
      ball.wicketKind = pickFrom(WICKET_KINDS, rng);
      ball.dismissed = ball.batter;
      break;
    case 'wide':
      ball.extras = 1;
      ball.extraType = 'wide';
      ball.legal = false;
      break;
    case 'noball':
      ball.extras = 1;
      ball.extraType = 'noball';
      ball.legal = false;
      ball.runs = pickFrom(NOBALL_BAT_RUNS, rng);
      break;
    case 'bye':
    case 'legbye':
      ball.extras = 1;
      ball.extraType = outcome;
      break;
    case 'dot':
      break;
    default:
      ball.runs = Number(outcome); // '1', '2', '3', '4', '6'
  }

  // Where the ball went, for the field view. Only shots that score off the bat have a direction.
  if (ball.runs > 0) ball.angle = Math.floor(rng() * 360);

  // Update the innings.
  inn.score = applyBall(inn.score, ball);
  inn.startedOver = inn.over;
  inn.overRuns += ball.runs + ball.extras;

  // Batters cross when they run an odd number. A wide has no running here.
  let runsRun = ball.runs;
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') runsRun = ball.extras;
  if (runsRun % 2 === 1) swapStrike(inn);

  if (ball.wicket) {
    inn.striker = inn.nextBatter;
    inn.nextBatter += 1;
  }
  if (ball.legal) inn.legalInOver += 1;

  const overComplete = inn.legalInOver === 6;
  const allOut = inn.score.wickets >= 10;
  const oversDone = overComplete && inn.over >= state.maxOvers;
  const chased = state.innings === 2 && inn.score.runs >= state.target;
  const inningsOver = allOut || oversDone || chased;

  // An innings can end in the middle of an over (all out, or target chased).
  // That partial over still ends, so predictions on it can be scored.
  let overEnd = null;
  if (overComplete || inningsOver) {
    overEnd = { innings: state.innings, over: inn.over, runs: inn.overRuns, partial: !overComplete };
  }

  ball.score = { ...inn.score };
  if (state.innings === 2) ball.score.target = state.target;
  ball.overEnd = overEnd !== null;
  ball.inningsEnd = inningsOver;
  ball.matchEnd = false;
  ball.result = null;

  if (inningsOver && state.innings === 1) {
    state.target = inn.score.runs + 1;
    state.innings = 2;
    state.inn = newInnings(1 - inn.battingIdx);
  } else if (inningsOver) {
    state.done = true;
    if (chased) {
      state.result = `${batting.name} won by ${10 - inn.score.wickets} wickets`;
      state.winnerIdx = inn.battingIdx;
    } else if (inn.score.runs === state.target - 1) {
      state.result = 'Match tied';
    } else {
      state.result = `${bowling.name} won by ${state.target - 1 - inn.score.runs} runs`;
      state.winnerIdx = 1 - inn.battingIdx;
    }
    ball.matchEnd = true;
    ball.result = state.result;
  } else if (overComplete) {
    // Start the next over: batters swap ends and a different bowler bowls.
    swapStrike(inn);
    inn.over += 1;
    inn.legalInOver = 0;
    inn.overRuns = 0;
    inn.bowler = (inn.bowler + 1) % BOWLER_COUNT;
  }

  return { ball, overEnd };
}

module.exports = { newMatchState, nextBall, currentPosition, FORCED_OUTCOMES };
