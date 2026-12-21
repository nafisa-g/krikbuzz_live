// One line of commentary per ball.
//
// Every ball gets a template line straight away, so the feed never waits for
// the AI. The engine then asks the LLM for a better line in the background
// and swaps it in only if it passes isValidCommentary().
const { isGrounded } = require('./grounding');

function templateCommentary(ball) {
  if (ball.wicket) return `WICKET! ${ball.dismissed} is out, ${ball.wicketKind}. ${ball.bowler} was the bowler.`;
  if (ball.extraType === 'wide') return `Wide from ${ball.bowler}. One extra run.`;
  if (ball.extraType === 'noball') {
    return ball.runs > 0
      ? `No-ball from ${ball.bowler}, and ${ball.batter} takes ${ball.runs} off it.`
      : `No-ball from ${ball.bowler}. One extra run.`;
  }
  if (ball.extraType === 'bye') return `${ball.batter} misses, and they run a bye.`;
  if (ball.extraType === 'legbye') return `Off the pad of ${ball.batter}, and they run a leg-bye.`;
  if (ball.runs === 6) return `SIX! ${ball.batter} sends ${ball.bowler} over the rope.`;
  if (ball.runs === 4) return `FOUR! ${ball.batter} finds the boundary off ${ball.bowler}.`;
  if (ball.runs === 0) return `${ball.batter} defends. No run.`;
  if (ball.runs === 1) return `${ball.batter} takes a single.`;
  return `${ball.batter} places it in the gap and they run ${ball.runs}.`;
}

// Only these fields are shown to the LLM: "generated from the ball data only".
function ballForPrompt(ball) {
  return {
    over: ball.over,
    ball: ball.ball,
    bowler: ball.bowler,
    batter: ball.batter,
    runsOffBat: ball.runs,
    extras: ball.extras,
    extraType: ball.extraType,
    wicket: ball.wicket,
    wicketKind: ball.wicketKind,
    teamScore: { runs: ball.score.runs, wickets: ball.score.wickets, overs: ball.score.overs },
  };
}

const SYSTEM_PROMPT = [
  'You are a cricket commentator. Write ONE short line (at most 20 words) about this single delivery.',
  'Use only the JSON you are given. Do not mention any player, number or event that is not in it.',
  'No emojis, no hashtags, no quotation marks.',
].join(' ');

// Rejects AI lines that contradict the ball.
function isValidCommentary(text, ball) {
  if (!text || text.length > 200) return false;
  if (!isGrounded(text, ballForPrompt(ball))) return false;
  if (/\bsix\b/i.test(text) && ball.runs !== 6) return false;
  if (/\bfour\b/i.test(text) && ball.runs !== 4) return false;
  if (/\b(wicket|out|dismissed)\b/i.test(text) && !ball.wicket) return false;
  return true;
}

// Returns a verified AI line, or null (keep the template).
async function aiCommentary(ball, llm) {
  const reply = await llm.chat({
    kind: 'background',
    system: SYSTEM_PROMPT,
    user: JSON.stringify(ballForPrompt(ball)),
    maxTokens: 60,
    timeoutMs: 4000,
  });
  if (!reply) return null;
  const line = reply.split('\n')[0].replace(/^["'\s]+|["'\s]+$/g, '');
  return isValidCommentary(line, ball) ? line : null;
}

module.exports = { templateCommentary, aiCommentary, isValidCommentary, ballForPrompt };
