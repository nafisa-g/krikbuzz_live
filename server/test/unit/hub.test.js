// Tests the WebSocket hub against a real HTTP server, with an in-memory
// array standing in for the balls collection.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { WebSocket } = require('ws');
const { createHub } = require('../../src/hub');

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function startHub({ loadDelayMs = 0 } = {}) {
  const stored = []; // the fake "database"
  const server = http.createServer();
  const hub = createHub({
    server,
    matchExists: async (matchId) => matchId === 'demo',
    async loadBallsSince(matchId, since) {
      const found = stored.filter((ball) => ball.seq > since); // read first...
      await sleep(loadDelayMs); // ...then be slow, so live balls arrive mid-replay
      return found;
    },
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();

  // Mirrors the engine: store the ball first, then broadcast it.
  function bowl(seq) {
    const ball = { matchId: 'demo', seq, runs: seq % 7, ts: Date.now() };
    stored.push(ball);
    hub.broadcast('demo', { type: 'ball', ...ball });
  }
  async function close() {
    hub.close();
    await new Promise((resolve) => { server.close(resolve); });
  }
  return { hub, port, bowl, close };
}

// Opens a client and collects every message it receives.
function connect(port, query) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws${query}`);
  const messages = [];
  ws.on('message', (raw) => messages.push({ ...JSON.parse(raw.toString()), receivedAt: Date.now() }));
  const opened = new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
  const closed = new Promise((resolve) => { ws.on('close', (code) => resolve(code)); });
  return { ws, messages, opened, closed, seqs: () => messages.filter((m) => m.type === 'ball').map((m) => m.seq) };
}

test('50 clients each receive every ball, in order, well within 1 second', async () => {
  const { port, bowl, close, hub } = await startHub();
  const clients = Array.from({ length: 50 }, () => connect(port, '?matchId=demo'));
  await Promise.all(clients.map((c) => c.opened));
  await sleep(50);
  assert.equal(hub.clientCount('demo'), 50);

  for (let seq = 1; seq <= 20; seq += 1) { bowl(seq); await sleep(5); }
  await sleep(200);

  const expected = Array.from({ length: 20 }, (_, i) => i + 1);
  for (const client of clients) {
    assert.deepEqual(client.seqs(), expected);
    for (const message of client.messages) assert.ok(message.receivedAt - message.ts < 1000);
  }
  clients.forEach((c) => c.ws.close());
  await close();
});

test('a reconnecting client gets every missed ball, in order, before live ones', async () => {
  const { port, bowl, close } = await startHub();
  const first = connect(port, '?matchId=demo');
  await first.opened;
  await sleep(30);
  bowl(1); bowl(2); bowl(3);
  await sleep(50);
  assert.deepEqual(first.seqs(), [1, 2, 3]);
  first.ws.close(); // the fan loses network after ball 3

  bowl(4); bowl(5); bowl(6); // missed while offline

  const second = connect(port, '?matchId=demo&since=3');
  await second.opened;
  await sleep(50);
  bowl(7); // live again
  await sleep(50);
  assert.deepEqual(second.seqs(), [4, 5, 6, 7]);
  second.ws.close();
  await close();
});

test('balls bowled DURING the replay are neither lost nor duplicated', async () => {
  const { port, bowl, close } = await startHub({ loadDelayMs: 150 });
  for (let seq = 1; seq <= 5; seq += 1) bowl(seq);

  const client = connect(port, '?matchId=demo&since=2');
  await client.opened;
  await sleep(50); // the client is now waiting on the slow "database" read
  bowl(6); bowl(7); // these arrive while the replay is still loading
  await sleep(300);
  bowl(8);
  await sleep(50);

  assert.deepEqual(client.seqs(), [3, 4, 5, 6, 7, 8]);
  client.ws.close();
  await close();
});

test('since=0 replays everything; no since means live only', async () => {
  const { port, bowl, close } = await startHub();
  bowl(1); bowl(2);
  const all = connect(port, '?matchId=demo&since=0');
  const liveOnly = connect(port, '?matchId=demo');
  await Promise.all([all.opened, liveOnly.opened]);
  await sleep(50);
  bowl(3);
  await sleep(50);
  assert.deepEqual(all.seqs(), [1, 2, 3]);
  assert.deepEqual(liveOnly.seqs(), [3]);
  all.ws.close(); liveOnly.ws.close();
  await close();
});

test('other messages (chat) reach clients, and ping gets a pong', async () => {
  const { port, hub, close } = await startHub();
  const client = connect(port, '?matchId=demo');
  await client.opened;
  await sleep(30);
  hub.broadcast('demo', { type: 'chat', message: { text: 'hi' } });
  client.ws.send('{"type":"ping"}');
  await sleep(50);
  assert.deepEqual(client.messages.map((m) => m.type), ['chat', 'pong']);
  client.ws.close();
  await close();
});

test('an unknown match is closed with code 1008, and a closed client leaves the room', async () => {
  const { port, hub, close } = await startHub();
  const unknown = connect(port, '?matchId=nope');
  assert.equal(await unknown.closed, 1008);

  const client = connect(port, '?matchId=demo');
  await client.opened;
  await sleep(30);
  assert.equal(hub.clientCount('demo'), 1);
  client.ws.close();
  await client.closed;
  await sleep(30);
  assert.equal(hub.clientCount('demo'), 0);
  await close();
});

test('only the /ws path is upgraded', async () => {
  const { port, close } = await startHub();
  const wrongPath = new WebSocket(`ws://127.0.0.1:${port}/other`);
  const failed = await new Promise((resolve) => {
    wrongPath.on('error', () => resolve(true));
    wrongPath.on('open', () => resolve(false));
  });
  assert.equal(failed, true);
  await close();
});
