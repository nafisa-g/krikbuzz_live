const test = require('node:test');
const assert = require('node:assert/strict');
const { templateCommentary, aiCommentary, isValidCommentary } = require('../../src/lib/commentary');
const { moderate, failsWordList } = require('../../src/lib/moderation');
const { createLlm } = require('../../src/lib/llm');

const BALL = {
  over: 4, ball: 3, bowler: 'Rahul Dsouza', batter: 'Arjun Varma', nonStriker: 'Kabir Shetty',
  runs: 4, extras: 0, extraType: null, legal: true, wicket: false, wicketKind: null, dismissed: null,
  score: { runs: 31, wickets: 1, overs: '3.3' },
};
const fakeLlm = (reply) => ({ enabled: true, chat: async () => reply });

test('every kind of ball gets a template line that passes its own validation', () => {
  const variants = [
    {}, { runs: 0 }, { runs: 1 }, { runs: 6 },
    { runs: 0, wicket: true, wicketKind: 'caught', dismissed: 'Arjun Varma' },
    { runs: 0, extras: 1, extraType: 'wide', legal: false },
    { runs: 4, extras: 1, extraType: 'noball', legal: false },
    { runs: 0, extras: 1, extraType: 'bye' },
    { runs: 0, extras: 1, extraType: 'legbye' },
  ];
  for (const variant of variants) {
    const ball = { ...BALL, ...variant };
    const line = templateCommentary(ball);
    assert.ok(line.length > 0 && !line.includes('undefined') && !line.includes('null'), line);
  }
});

test('AI commentary is accepted when it matches the ball', async () => {
  const line = await aiCommentary(BALL, fakeLlm('Arjun Varma drives Rahul Dsouza through the covers for four.'));
  assert.equal(line, 'Arjun Varma drives Rahul Dsouza through the covers for four.');
});

test('AI commentary that contradicts or adds to the ball is rejected', () => {
  assert.equal(isValidCommentary('Huge six from Arjun Varma!', BALL), false); // it was a four
  assert.equal(isValidCommentary('Arjun Varma is out!', BALL), false); // no wicket fell
  assert.equal(isValidCommentary('That brings up his 50 off 28 balls.', BALL), false); // invented numbers
  assert.equal(isValidCommentary('', BALL), false);
  assert.equal(isValidCommentary('x'.repeat(201), BALL), false);
});

test('a failed AI call returns null so the template stays', async () => {
  assert.equal(await aiCommentary(BALL, fakeLlm(null)), null);
});

test('the word list blocks abuse, including disguised spellings', () => {
  for (const text of ['you are an idiot', 'what a f u c k'.replace(/ /g, ''), 'sh1t bowling', 'go die', 'kill yourself', 'FUUUUCK', 'chutiya umpire']) {
    assert.equal(failsWordList(text), true, text);
  }
});

test('the word list lets normal cricket talk through', () => {
  for (const text of ['What a shot!', 'That was a stupid shot selection', 'Class batting from Varma', 'He should bowl the last over', 'kill the game off now', '4 runs needed off 3']) {
    assert.equal(failsWordList(text), false, text);
  }
});

test('moderation: word list first, then the AI verdict, and allow if the AI is down', async () => {
  assert.deepEqual(await moderate('you are an idiot', fakeLlm('ALLOW')), { allowed: false, by: 'wordlist' });
  assert.deepEqual(await moderate('nobody wants your kind here', fakeLlm('BLOCK')), { allowed: false, by: 'ai' });
  assert.deepEqual(await moderate('great over', fakeLlm('ALLOW')), { allowed: true, by: 'ai' });
  assert.deepEqual(await moderate('great over', fakeLlm(null)), { allowed: true, by: 'none' });
  assert.deepEqual(await moderate('great over', undefined), { allowed: true, by: 'none' });
});

test('the LLM client is off without configuration and never throws', async () => {
  const off = createLlm({ baseUrl: '', apiKey: '', model: '', rpmBackground: 1, dailyBackground: 1, dailyInteractive: 1 });
  assert.equal(off.enabled, false);
  assert.equal(await off.chat({ kind: 'interactive', system: 's', user: 'u' }), null);
});

test('the LLM client stops calling once the daily budget is used', async () => {
  const realFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return { ok: true, json: async () => ({ choices: [{ message: { content: ' hello ' } }] }) };
  };
  try {
    const llm = createLlm({ baseUrl: 'http://llm.test/v1', apiKey: 'k', model: 'm', rpmBackground: 5, dailyBackground: 5, dailyInteractive: 2 });
    assert.equal(await llm.chat({ kind: 'interactive', system: 's', user: 'u' }), 'hello');
    assert.equal(await llm.chat({ kind: 'interactive', system: 's', user: 'u' }), 'hello');
    assert.equal(await llm.chat({ kind: 'interactive', system: 's', user: 'u' }), null); // over budget
    assert.equal(calls, 2);
    global.fetch = async () => { throw new Error('network down'); };
    assert.equal(await llm.chat({ kind: 'background', system: 's', user: 'u' }), null);
  } finally {
    global.fetch = realFetch;
  }
});

test('a reasoning model gets extra token room and a reasoning effort; other models do not', async () => {
  const realFetch = global.fetch;
  const bodies = [];
  global.fetch = async (url, options) => {
    bodies.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };
  try {
    const base = { baseUrl: 'http://llm.test/v1', apiKey: 'k', model: 'm', rpmBackground: 5, dailyBackground: 5, dailyInteractive: 5 };
    await createLlm(base).chat({ kind: 'interactive', system: 's', user: 'u', maxTokens: 50 });
    await createLlm({ ...base, reasoningEffort: 'low', reasoningTokens: 600 }).chat({ kind: 'interactive', system: 's', user: 'u', maxTokens: 50 });
    assert.equal(bodies[0].max_tokens, 50);
    assert.equal('reasoning_effort' in bodies[0], false);
    assert.equal(bodies[1].max_tokens, 650);
    assert.equal(bodies[1].reasoning_effort, 'low');
  } finally {
    global.fetch = realFetch;
  }
});

test('background calls can use their own model and are spaced out by the gap setting', async () => {
  const realFetch = global.fetch;
  const models = [];
  global.fetch = async (url, options) => {
    models.push(JSON.parse(options.body).model);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };
  try {
    const llm = createLlm({ baseUrl: 'http://llm.test/v1', apiKey: 'k', model: 'small', modelBackground: 'big', backgroundGapSeconds: 60, rpmBackground: 5, dailyBackground: 5, dailyInteractive: 5 });
    assert.equal(await llm.chat({ kind: 'background', system: 's', user: 'u' }), 'ok');
    assert.equal(await llm.chat({ kind: 'background', system: 's', user: 'u' }), null); // inside the gap: skipped
    assert.equal(await llm.chat({ kind: 'interactive', system: 's', user: 'u' }), 'ok'); // the gap does not hold up Ask
    assert.deepEqual(models, ['big', 'small']);
    assert.equal(llm.usage().background, 1); // a skipped call does not use up the daily budget
  } finally {
    global.fetch = realFetch;
  }
});
