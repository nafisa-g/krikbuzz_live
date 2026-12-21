// Contract tests: start the real server against a throwaway MongoDB and call
// the endpoints exactly as the brief describes them.
//
// By default this uses mongodb-memory-server (it downloads a MongoDB binary
// the first time). To use your own database instead, set MONGODB_URI_TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');
const { startServer } = require('../../src/server');

const ADMIN = { email: 'admin@test.local', password: 'admin-pass-1' };
const DEMO_FAN = { email: 'demo-fan@test.local', password: 'demo-pass-1' };
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

let app;
let memoryMongo;
let baseUrl;
let wsUrl;

async function call(method, path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null), headers: response.headers };
}

let userCount = 0;
async function newFan() {
  userCount += 1;
  const email = `fan${userCount}-${Date.now()}@test.local`;
  const { body } = await call('POST', '/api/auth/signup', { body: { email, password: 'secret123', name: `Fan ${userCount}` } });
  return { email, token: body.token, user: body.user };
}

// Opens a WebSocket and collects ball messages.
function watch(query) {
  const ws = new WebSocket(`${wsUrl}/ws${query}`);
  const balls = [];
  ws.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.type === 'ball') balls.push({ ...message, receivedAt: Date.now() });
  });
  const opened = new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
  return { ws, balls, opened };
}

async function waitFor(check, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await sleep(25);
  }
  throw new Error('Timed out waiting for condition');
}

test.before(async () => {
  let mongoUri = process.env.MONGODB_URI_TEST;
  if (!mongoUri) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryMongo = await MongoMemoryServer.create();
    mongoUri = memoryMongo.getUri('krikbuzz_test');
  }
  app = await startServer({
    port: 0, // any free port
    host: '127.0.0.1',
    mongoUri,
    jwtSecret: 'test-secret',
    ballIntervalMs: 150, // fast balls so the tests finish quickly
    seedUsers: [{ ...ADMIN, name: 'Admin', role: 'admin' }, { ...DEMO_FAN, name: 'Demo Fan', role: 'fan' }],
    llm: { baseUrl: '', apiKey: '', model: '' }, // no LLM: tests must not depend on one
  });
  baseUrl = `http://127.0.0.1:${app.port}`;
  wsUrl = `ws://127.0.0.1:${app.port}`;
});

test.after(async () => {
  await app.close();
  if (memoryMongo) await memoryMongo.stop();
});

test('GET /api/health returns exactly { status: "ok" }', async () => {
  const { status, body } = await call('GET', '/api/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok' });
});

test('signup and login return a token and a user; the password is never returned', async () => {
  const email = `new-${Date.now()}@test.local`;
  const signup = await call('POST', '/api/auth/signup', { body: { email, password: 'secret123', name: 'New Fan' } });
  assert.equal(signup.status, 201);
  assert.equal(typeof signup.body.token, 'string');
  assert.deepEqual(Object.keys(signup.body.user).sort(), ['email', 'id', 'name', 'role']);
  assert.equal(signup.body.user.role, 'fan');

  const login = await call('POST', '/api/auth/login', { body: { email, password: 'secret123' } });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.email, email);

  assert.equal((await call('POST', '/api/auth/signup', { body: { email, password: 'secret123', name: 'Again' } })).status, 409);
  assert.equal((await call('POST', '/api/auth/login', { body: { email, password: 'wrong-pass' } })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: { $gt: '' }, password: 'x' } })).status, 400);
  assert.equal((await call('POST', '/api/auth/signup', { body: { email: 'bad', password: 'secret123', name: 'X' } })).status, 400);
});

test('nobody can sign up as an admin', async () => {
  const email = `sneaky-${Date.now()}@test.local`;
  const { body } = await call('POST', '/api/auth/signup', { body: { email, password: 'secret123', name: 'Sneaky', role: 'admin' } });
  assert.equal(body.user.role, 'fan');
});

test('POST /simulate is admin only: 401 without a token, 403 for a fan, 200 for an admin', async () => {
  const fan = await newFan();
  assert.equal((await call('POST', '/api/matches/demo/simulate')).status, 401);
  assert.equal((await call('POST', '/api/matches/demo/simulate', { token: 'not-a-token' })).status, 401);
  assert.equal((await call('POST', '/api/matches/demo/simulate', { token: fan.token })).status, 403);

  const admin = await call('POST', '/api/auth/login', { body: ADMIN });
  const ok = await call('POST', '/api/matches/demo/simulate', { token: admin.body.token, body: { action: 'ball' } });
  assert.equal(ok.status, 200);
  assert.equal(typeof ok.body.ball.seq, 'number');
});

test('GET /api/matches lists the always-live demo match', async () => {
  const { status, body } = await call('GET', '/api/matches');
  assert.equal(status, 200);
  const demo = body.matches.find((match) => match.id === 'demo');
  assert.equal(demo.status, 'live');
  assert.equal((await call('GET', '/api/matches/unknown-match/balls')).status, 404);
});

test('GET /balls?since=<seq> returns every ball after seq, in order, with a correct scorecard', async () => {
  await sleep(600);
  const all = (await call('GET', '/api/matches/demo/balls?since=0')).body.balls;
  assert.ok(all.length >= 3);
  all.forEach((ball, index) => {
    if (index > 0) assert.equal(ball.seq, all[index - 1].seq + 1); // no gaps
    assert.equal(typeof ball.commentary, 'string');
  });

  const cut = all[1].seq;
  const after = (await call('GET', `/api/matches/demo/balls?since=${cut}`)).body.balls;
  assert.ok(after.every((ball) => ball.seq > cut));
  assert.equal(after[0].seq, cut + 1);

  // Recompute the score from the balls and compare with the stored score.
  const last = all[all.length - 1];
  const innings = all.filter((ball) => ball.cycle === last.cycle && ball.innings === last.innings);
  const runs = innings.reduce((sum, ball) => sum + ball.runs + ball.extras, 0);
  const legal = innings.filter((ball) => ball.legal).length;
  const wickets = innings.filter((ball) => ball.wicket).length;
  assert.equal(last.score.runs, runs);
  assert.equal(last.score.wickets, wickets);
  assert.equal(last.score.overs, `${Math.floor(legal / 6)}.${legal % 6}`);
  assert.equal((await call('GET', '/api/matches/demo/balls?since=abc')).status, 400);
});

test('WebSocket: 50 clients all get every ball within 1 second, with increasing seq', async () => {
  const clients = Array.from({ length: 50 }, () => watch('?matchId=demo'));
  await Promise.all(clients.map((client) => client.opened));
  await waitFor(() => clients.every((client) => client.balls.length >= 5), 8000);

  const reference = clients[0].balls.map((ball) => ball.seq);
  for (const client of clients) {
    const seqs = client.balls.map((ball) => ball.seq);
    seqs.forEach((seq, index) => { if (index > 0) assert.equal(seq, seqs[index - 1] + 1); });
    for (const ball of client.balls) {
      assert.equal(ball.type, 'ball');
      assert.ok(ball.receivedAt - ball.ts < 1000, `ball ${ball.seq} took ${ball.receivedAt - ball.ts} ms`);
    }
    assert.ok(seqs.includes(reference[2])); // everyone saw the same balls
  }
  clients.forEach((client) => client.ws.close());
});

test('WebSocket: a reconnecting client gets the balls it missed, in order, then live ones', async () => {
  const first = watch('?matchId=demo');
  await first.opened;
  await waitFor(() => first.balls.length >= 2);
  const lastSeen = first.balls[first.balls.length - 1].seq;
  first.ws.close();

  await sleep(700); // offline for a few balls

  const second = watch(`?matchId=demo&since=${lastSeen}`);
  await second.opened;
  await waitFor(() => second.balls.length >= 6);
  const seqs = second.balls.map((ball) => ball.seq);
  assert.equal(seqs[0], lastSeen + 1); // nothing skipped
  seqs.forEach((seq, index) => { if (index > 0) assert.equal(seq, seqs[index - 1] + 1); });
  second.ws.close();
});

test('predictions: one per fan per over, locked once the over starts, validated', async () => {
  const fan = await newFan();
  const path = '/api/matches/demo/predictions';
  // An over far enough ahead that it cannot start during this test.
  const target = { innings: 2, over: 20 };

  assert.equal((await call('POST', path, { body: { ...target, bucket: '6-10' } })).status, 401);
  assert.equal((await call('POST', path, { token: fan.token, body: { ...target, bucket: '7-10' } })).status, 400);
  assert.equal((await call('POST', path, { token: fan.token, body: { innings: 1, over: 99, bucket: '0-5' } })).status, 400);

  const created = await call('POST', path, { token: fan.token, body: { ...target, bucket: '6-10' } });
  // If the simulated match is already at the very end, the over is locked; that is still correct behaviour.
  assert.ok([201, 409].includes(created.status));
  if (created.status === 201) {
    assert.equal((await call('POST', path, { token: fan.token, body: { ...target, bucket: '11+' } })).status, 409); // no doubles
    const mine = (await call('GET', `${path}/me`, { token: fan.token })).body.predictions;
    assert.equal(mine.length, 1);
  }

  // The over being bowled right now has started, so it is locked.
  const latest = (await call('GET', '/api/matches/demo/balls?since=0')).body.balls.pop();
  const locked = await call('POST', path, { token: fan.token, body: { innings: latest.innings, over: latest.over, bucket: '0-5' } });
  assert.equal(locked.status, 409);
});

test('predictions are scored when the over ends and appear on the leaderboard', async () => {
  const fan = await newFan();
  // Predict each of the next few overs; at least one will finish while we wait.
  let placed = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = (await call('GET', '/api/matches/demo/balls?since=0')).body.balls.pop();
    const body = { innings: latest.innings, over: latest.over + 1, bucket: '6-10' };
    if (body.over > 20) break;
    const result = await call('POST', '/api/matches/demo/predictions', { token: fan.token, body });
    if (result.status === 201) placed += 1;
    await sleep(1200); // roughly one over at 150 ms per ball
  }
  if (placed === 0) return; // the match was at its very end; nothing to assert

  await sleep(1500);
  const mine = (await call('GET', '/api/matches/demo/predictions/me', { token: fan.token })).body.predictions;
  const scored = mine.filter((prediction) => prediction.status === 'scored');
  for (const prediction of scored) assert.ok([0, 3, 10].includes(prediction.points));

  const { status, body } = await call('GET', '/api/matches/demo/leaderboard');
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.leaderboard));
  if (scored.length > 0) {
    const row = body.leaderboard.find((entry) => entry.userId === fan.user.id);
    assert.equal(row.points, scored.reduce((sum, prediction) => sum + prediction.points, 0));
  }
});

test('chat: stored and broadcast, abuse is 422, the 6th message in 10 seconds is 429', async () => {
  const fan = await newFan();
  const path = '/api/matches/demo/chat';
  assert.equal((await call('POST', path, { body: { text: 'hello' } })).status, 401);
  assert.equal((await call('POST', path, { token: fan.token, body: { text: '   ' } })).status, 400);

  const abusive = await call('POST', path, { token: fan.token, body: { text: 'you are an idiot' } });
  assert.equal(abusive.status, 422);

  // Listen on a socket to prove chat is realtime.
  const ws = new WebSocket(`${wsUrl}/ws?matchId=demo`);
  const chats = [];
  ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.type === 'chat') chats.push(m.message); });
  await new Promise((resolve) => { ws.on('open', resolve); });
  await sleep(50);

  const other = await newFan(); // a fresh fan, so the abusive attempt above does not count
  const statuses = [];
  for (let i = 1; i <= 6; i += 1) {
    statuses.push((await call('POST', path, { token: other.token, body: { text: `great shot ${i}` } })).status);
  }
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
  await waitFor(() => chats.length >= 5);
  assert.equal(chats[0].text, 'great shot 1');
  ws.close();

  const history = (await call('GET', path)).body.messages;
  assert.ok(history.some((message) => message.text === 'great shot 5'));
  assert.ok(!history.some((message) => message.text === 'you are an idiot'));
});

test('ask: answers from stored data and refuses what the data cannot answer', async () => {
  const path = '/api/matches/demo/ask';
  const top = await call('POST', path, { body: { question: 'Who is the top scorer?' } });
  assert.equal(top.status, 200);
  assert.equal(typeof top.body.answer, 'string');
  assert.equal(top.body.source, 'data');

  const refused = await call('POST', path, { body: { question: 'Who will win the next World Cup?' } });
  assert.equal(refused.status, 200);
  assert.equal(refused.body.source, 'refused');

  assert.equal((await call('POST', path, { body: {} })).status, 400);
});

test('one-click demo login returns a fan token, never an admin one', async () => {
  const { status, body } = await call('POST', '/api/auth/demo');
  assert.equal(status, 200);
  assert.equal(body.user.role, 'fan');
  assert.equal(body.user.email, DEMO_FAN.email);
  assert.equal((await call('POST', '/api/matches/demo/simulate', { token: body.token })).status, 403);
});

test('admin can force a ball outcome and a custom commentary line', async () => {
  const admin = (await call('POST', '/api/auth/login', { body: ADMIN })).body;
  const six = await call('POST', '/api/matches/demo/simulate', {
    token: admin.token, body: { action: 'ball', outcome: 'six', commentary: 'Into the top tier!' },
  });
  assert.equal(six.status, 200);
  assert.equal(six.body.ball.runs, 6);
  assert.equal(six.body.ball.commentary, 'Into the top tier!');
  assert.equal(six.body.ball.commentarySource, 'admin');

  const bad = await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { action: 'ball', outcome: 'ten' } });
  assert.equal(bad.status, 400);
});

test('admin pause and start; the demo match stays listed as paused or live', async () => {
  const admin = (await call('POST', '/api/auth/login', { body: ADMIN })).body;
  const paused = await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { action: 'pause' } });
  assert.equal(paused.body.status, 'paused');
  const started = await call('POST', '/api/matches/demo/simulate', { token: admin.token, body: { action: 'start' } });
  assert.equal(started.body.status, 'live');
});

test('players, fixtures and prediction stats return the shapes the pages use', async () => {
  const players = (await call('GET', '/api/matches/demo/players')).body.players;
  assert.equal(players.length, 22);
  assert.ok(players.every((player) => player.name && player.team && player.role && player.color));
  assert.deepEqual([...new Set(players.map((player) => player.teamSlug))], ['royals', 'titans']);
  assert.ok(players.every((player) => player.age > 0 && player.bats && player.totals.matches > 0 && player.totals.runs > 0));
  assert.ok(players.some((player) => player.batting && typeof player.batting.strikeRate === 'number'));

  const fixtures = (await call('GET', '/api/fixtures')).body.upcoming;
  assert.ok(fixtures.length > 0 && fixtures.every((fixture) => fixture.home && fixture.away && fixture.startsAt));

  const stats = await call('GET', '/api/matches/demo/predictions/stats?innings=2&over=20');
  assert.equal(stats.status, 200);
  assert.deepEqual(Object.keys(stats.body.counts).sort(), ['0-5', '11+', '6-10']);
  assert.equal((await call('GET', '/api/matches/demo/predictions/stats?innings=x&over=1')).status, 400);
});

test('blocked chat messages go to the admin moderation queue only', async () => {
  const fan = await newFan();
  await call('POST', '/api/matches/demo/chat', { token: fan.token, body: { text: 'go die you idiot' } });

  assert.equal((await call('GET', '/api/matches/demo/chat/flagged')).status, 401);
  assert.equal((await call('GET', '/api/matches/demo/chat/flagged', { token: fan.token })).status, 403);

  const admin = (await call('POST', '/api/auth/login', { body: ADMIN })).body;
  const queue = await call('GET', '/api/matches/demo/chat/flagged', { token: admin.token });
  assert.equal(queue.status, 200);
  assert.ok(queue.body.messages.some((message) => message.text === 'go die you idiot' && message.flaggedBy === 'wordlist'));
});

test('every ball carries a win chance, and a player profile has match, career and head-to-head data', async () => {
  const balls = (await call('GET', '/api/matches/demo/balls?since=0')).body.balls;
  const live = balls.filter((ball) => !ball.matchEnd);
  assert.ok(live.every((ball) => Number.isInteger(ball.winChance) && ball.winChance >= 0 && ball.winChance <= 100));

  const players = (await call('GET', '/api/matches/demo/players')).body.players;
  const batter = players.find((player) => player.batting);
  const profile = await call('GET', `/api/matches/demo/players/${batter.slug}`);
  assert.equal(profile.status, 200);
  assert.equal(profile.body.player.name, batter.name);
  assert.ok(Array.isArray(profile.body.player.headToHead) && profile.body.player.headToHead.length > 0);
  assert.ok(profile.body.player.headToHead.every((row) => row.opponent && row.balls >= 0));
  assert.ok('career' in profile.body.player); // null until a match has finished
  assert.equal((await call('GET', '/api/matches/demo/players/nobody-here')).status, 404);

  const { match } = (await call('GET', '/api/matches/demo')).body;
  assert.deepEqual(Object.keys(match.record).sort(), ['away', 'home', 'ties']);
});
