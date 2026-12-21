// The WebSocket hub: keeps one "room" of sockets per match and fans every
// message out to that room.
//
// Reconnect replay. A client connects to /ws?matchId=demo&since=41 meaning
// "the last ball I saw was seq 41". We must send balls 42, 43, ... in order,
// and only then live balls, with no gaps and no duplicates. The steps:
//   1. Put the client in the room at once, marked `replaying`. Live messages
//      that arrive now are queued for this client, not sent.
//   2. Read every stored ball after `since` and send them in order.
//   3. Send the queue, skipping any ball already sent in step 2.
//   4. Clear `replaying`; from here the client gets live messages directly.
// Each client remembers `lastSeq`, the highest ball it has been sent, and a
// ball is only ever sent if its seq is higher. That one check gives both
// "in order" and "no duplicates".
const { WebSocketServer } = require('ws');

const MAX_BUFFERED_BYTES = 1_000_000; // a client this far behind is dropped

function createHub({ server, path = '/ws', matchExists, loadBallsSince, heartbeatMs = 30_000 }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const rooms = new Map(); // matchId -> Set of clients

  function send(client, data) {
    const { ws } = client;
    if (ws.readyState !== ws.OPEN) return;
    if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      ws.terminate(); // too slow to keep up; it can reconnect with ?since=
      return;
    }
    ws.send(data);
  }

  // `item` is { type, seq, data } where data is the JSON string to send.
  function deliver(client, item) {
    if (item.type === 'ball') {
      if (client.lastSeq !== null && item.seq <= client.lastSeq) return; // already sent
      client.lastSeq = item.seq;
    }
    send(client, item.data);
  }

  // Sends `message` to every client watching the match.
  function broadcast(matchId, message) {
    const room = rooms.get(matchId);
    if (!room) return;
    // Stringify once, not once per client.
    const item = { type: message.type, seq: message.seq, data: JSON.stringify(message) };
    for (const client of room) {
      if (client.replaying) client.queue.push(item);
      else deliver(client, item);
    }
  }

  function leave(client) {
    const room = rooms.get(client.matchId);
    if (!room) return;
    room.delete(client);
    if (room.size === 0) rooms.delete(client.matchId);
  }

  async function onConnection(ws, url) {
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceText = url.searchParams.get('since');
    const since = sinceText !== null && /^\d+$/.test(sinceText) ? Number(sinceText) : null;

    const client = { ws, matchId, lastSeq: since, replaying: true, queue: [] };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => leave(client));
    ws.on('error', () => ws.terminate());
    ws.on('message', (raw) => {
      // The only thing a client may send is a keep-alive ping.
      if (raw.toString() === '{"type":"ping"}') send(client, '{"type":"pong"}');
    });

    try {
      if (!(await matchExists(matchId))) {
        ws.close(1008, 'Unknown match');
        return;
      }
      if (ws.readyState !== ws.OPEN) return; // the client left while we were checking
      // Step 1: join the room before reading the database, so nothing is missed.
      if (!rooms.has(matchId)) rooms.set(matchId, new Set());
      rooms.get(matchId).add(client);

      // Step 2: replay stored balls (only when the client sent ?since=).
      if (since !== null) {
        const missed = await loadBallsSince(matchId, since);
        for (const ball of missed) {
          deliver(client, { type: 'ball', seq: ball.seq, data: JSON.stringify({ type: 'ball', ...ball }) });
        }
      }
      // Steps 3 and 4. No `await` between them, so no message can slip in.
      for (const item of client.queue) deliver(client, item);
      client.queue = [];
      client.replaying = false;
      if (ws.readyState !== ws.OPEN) leave(client); // closed during the replay
    } catch (error) {
      console.error('WebSocket setup failed:', error.message);
      ws.close(1011, 'Server error');
    }
  }

  // Only upgrade requests for our path become WebSockets.
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== path) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, url));
  });

  // Heartbeat: a socket that does not answer a ping within one interval is dead
  // (phone went into a tunnel). Close it so it stops taking up space.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();

  return {
    broadcast,
    clientCount: (matchId) => rooms.get(matchId)?.size || 0,
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}

module.exports = { createHub };
