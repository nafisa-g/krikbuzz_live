const test = require('node:test');
const assert = require('node:assert/strict');
const { buildFacts } = require('../../src/lib/stats');
const { answerQuestion, builtInAnswer, REFUSAL, NO_DATA } = require('../../src/lib/ask');
const { isGrounded, numbersIn } = require('../../src/lib/grounding');

// A hand-written innings so the expected numbers are easy to check by eye.
function ball(over, n, batter, bowler, extra = {}) {
  return {
    innings: 1, over, ball: n, battingTeam: 'Deccan Dynamos', bowlingTeam: 'Coastal Kings',
    batter, nonStriker: 'Kabir Shetty', bowler,
    runs: 0, extras: 0, extraType: null, legal: true, wicket: false, wicketKind: null, dismissed: null,
    ...extra,
  };
}
const BALLS = [
  ball(1, 1, 'Arjun Varma', 'Rahul Dsouza', { runs: 4 }),
  ball(1, 2, 'Arjun Varma', 'Rahul Dsouza', { runs: 6 }),
  ball(1, 3, 'Arjun Varma', 'Rahul Dsouza', { extras: 1, extraType: 'wide', legal: false }),
  ball(1, 3, 'Arjun Varma', 'Rahul Dsouza', { runs: 1 }),
  ball(1, 4, 'Kabir Shetty', 'Rahul Dsouza', { runs: 2 }),
  ball(1, 5, 'Kabir Shetty', 'Rahul Dsouza', { wicket: true, wicketKind: 'bowled', dismissed: 'Kabir Shetty' }),
  ball(1, 6, 'Rohan Iyer', 'Rahul Dsouza', { extras: 1, extraType: 'legbye' }),
  ball(2, 1, 'Rohan Iyer', 'Naveen Babu', { runs: 1, extras: 1, extraType: 'noball', legal: false }),
  ball(2, 1, 'Arjun Varma', 'Naveen Babu', { runs: 4 }),
];
const facts = buildFacts(BALLS);

test('facts are computed correctly from the balls', () => {
  const inn = facts.innings[0];
  assert.equal(inn.runs, 21);
  assert.equal(inn.wickets, 1);
  assert.equal(inn.overs, '1.1');
  assert.equal(inn.extras, 3);
  assert.equal(inn.fours, 2);
  assert.equal(inn.sixes, 1);
  assert.deepEqual(inn.topScorer, { name: 'Arjun Varma', runs: 15, balls: 4, fours: 2, sixes: 1, out: false });
  // Dsouza: 4+6+1(wide)+1+2 = 14 runs (the leg-bye is not his), 6 legal balls, 1 wicket.
  assert.deepEqual(inn.bestBowler, { name: 'Rahul Dsouza', overs: '1.0', legalBalls: 6, runs: 14, wickets: 1 });
  assert.deepEqual(inn.biggestOver, { over: 1, runs: 15 });
  assert.equal(inn.lastWicket.batter, 'Kabir Shetty');
  assert.equal(facts.chase, null);
});

test('"who is the top scorer?" is answered from the data', async () => {
  const { answer, source } = await answerQuestion({ question: 'Who is the top scorer?', facts });
  assert.equal(source, 'data');
  assert.match(answer, /Arjun Varma/);
  assert.match(answer, /15 runs/);
});

test('every built-in answer only uses numbers that exist in the facts', () => {
  const questions = [
    'who is the top scorer?', 'what is the score?', 'what is the run rate?', 'how many wickets have fallen?',
    'who is the best bowler?', 'how many sixes?', 'how many fours?', 'how many extras?', 'who was the last wicket?',
    'what is the target?', 'how many has Arjun Varma scored?', 'figures for Rahul Dsouza?', 'which was the biggest over?',
    'how many runs in over 1?', 'who is batting?', 'who is bowling?', 'how many overs bowled?', 'who won?',
  ];
  for (const question of questions) {
    const answer = builtInAnswer(question, facts);
    assert.ok(answer, `expected an answer for: ${question}`);
    assert.ok(isGrounded(answer, facts, question), `ungrounded answer for "${question}": ${answer}`);
  }
});

test('questions the data cannot answer are refused', async () => {
  for (const question of ['Who will win the World Cup?', 'What is the weather like?', 'How old is Arjun Varma?', 'Tell me a joke']) {
    const { answer, source } = await answerQuestion({ question, facts });
    assert.equal(source, 'refused', question);
    assert.equal(answer, REFUSAL);
  }
});

test('with no balls stored, it says so instead of guessing', async () => {
  const result = await answerQuestion({ question: 'What is the score?', facts: buildFacts([]) });
  assert.deepEqual(result, { answer: NO_DATA, source: 'refused' });
});

// A fake LLM lets us test the guardrail without calling a real model.
const fakeLlm = (reply) => ({ enabled: true, chat: async () => reply });

test('an AI answer with an invented number is thrown away', async () => {
  const { answer, source } = await answerQuestion({
    question: 'Describe the partnership', facts, llm: fakeLlm('They have put on 87 runs together.'),
  });
  assert.equal(source, 'refused');
  assert.equal(answer, REFUSAL);
});

test('an AI answer that only uses numbers from the facts is kept', async () => {
  const reply = 'Deccan Dynamos have 21 runs for 1 wicket, with 2 fours and 1 six.';
  const result = await answerQuestion({ question: 'Describe the partnership', facts, llm: fakeLlm(reply) });
  assert.deepEqual(result, { answer: reply, source: 'ai' });
});

test('an AI REFUSE and an AI failure both become a refusal', async () => {
  for (const reply of ['REFUSE', null]) {
    const { source } = await answerQuestion({ question: 'Describe the partnership', facts, llm: fakeLlm(reply) });
    assert.equal(source, 'refused');
  }
});

test('the chase is described in the second innings', () => {
  const second = BALLS.slice(0, 2).map((b) => ({ ...b, innings: 2, battingTeam: 'Coastal Kings', bowlingTeam: 'Deccan Dynamos' }));
  const chaseFacts = buildFacts([...BALLS, ...second]);
  assert.deepEqual(chaseFacts.chase, { target: 22, runsNeeded: 12, ballsRemaining: 118, requiredRunRate: 0.61 });
  assert.match(builtInAnswer('what is the required run rate?', chaseFacts), /need 12 runs from 118 balls/);
});

test('numbersIn finds whole and decimal numbers', () => {
  assert.deepEqual(numbersIn('21/1 after 1.1 overs, RR 18'), [21, 1, 1.1, 18]);
});

test('"summarise the match" uses a grounded AI answer, or a summary built from the data', async () => {
  const question = 'Summarise the match so far in two lines';
  const good = 'Deccan Dynamos are 21/1, led by Arjun Varma.';
  assert.deepEqual(await answerQuestion({ question, facts, llm: { enabled: true, chat: async () => good } }), { answer: good, source: 'ai' });

  for (const llm of [undefined, { enabled: true, chat: async () => null }, { enabled: true, chat: async () => 'They are 250/9.' }]) {
    const { answer, source } = await answerQuestion({ question, facts, llm });
    assert.equal(source, 'data');
    assert.match(answer, /Arjun Varma leads the batting/);
    assert.ok(isGrounded(answer, facts), 'the built summary only uses numbers from the facts');
  }
});

test('"which team is batting?" is answered from the data, however it is worded', () => {
  for (const question of ['which team is batting now', 'which is playing on i mean batting', 'Which side is bowling?', 'who is playing']) {
    assert.equal(builtInAnswer(question, facts), 'Deccan Dynamos are batting and Coastal Kings are bowling.', question);
  }
  assert.equal(builtInAnswer('which team will win', facts), null); // a prediction: not answered from data
});
