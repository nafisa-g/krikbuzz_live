// Wires everything together: database, HTTP server, WebSocket hub, engines.
// Exported as a function so the contract tests can start a real server.
const http = require('node:http');
const mongoose = require('mongoose');
const { User, Match, Ball, Prediction } = require('./models');
const { createHub } = require('./hub');
const { createApp } = require('./app');
const { createLlm } = require('./lib/llm');
const { MatchEngine } = require('./engine');
const { hashPassword } = require('./lib/password');
const { TEAMS } = require('./lib/teams');

async function seedUsers(seedUsersConfig) {
  for (const { email, password, name, role } of seedUsersConfig) {
    if (!email || !password) continue;
    const exists = await User.exists({ email: email.toLowerCase() });
    if (!exists) {
      await User.create({ email: email.toLowerCase(), name, role, passwordHash: await hashPassword(password) });
    }
  }
}

// Keeps one MatchEngine per match id.
function createRegistry({ hub, llm, intervalMs }) {
  const engines = new Map();

  // Returns the engine for a match, creating the match and engine if needed.
  async function ensure(matchId, title) {
    if (engines.has(matchId)) return engines.get(matchId);
    await Match.updateOne(
      { _id: matchId },
      { $setOnInsert: { title: title || `Match ${matchId}`, teams: TEAMS.map((team) => team.name), cycle: 0, summaries: [] } },
      { upsert: true },
    );
    const engine = new MatchEngine({ matchId, hub, llm, intervalMs });
    await engine.init();
    engines.set(matchId, engine);
    return engine;
  }

  return {
    ensure,
    get: (matchId) => engines.get(matchId),
    stopAll: () => engines.forEach((engine) => engine.stop()),
  };
}

async function startServer(config) {
  // Give up after 10 seconds instead of the default 30 if the database cannot be reached.
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });
  await Promise.all([User.init(), Ball.init(), Prediction.init()]); // make sure unique indexes exist
  await seedUsers(config.seedUsers);

  const llm = createLlm(config.llm);
  const server = http.createServer();

  const knownMatches = new Set(); // remembers ids so each connect is not a DB query
  const hub = createHub({
    server,
    async matchExists(matchId) {
      if (knownMatches.has(matchId)) return true;
      const exists = Boolean(await Match.exists({ _id: matchId }));
      if (exists) knownMatches.add(matchId);
      return exists;
    },
    loadBallsSince: (matchId, since) => Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).select('-_id').lean(),
  });

  const registry = createRegistry({ hub, llm, intervalMs: config.ballIntervalMs });
  server.on('request', createApp({ config, registry, hub, llm }));

  // The always-live demo match.
  const demo = await registry.ensure('demo', `${TEAMS[0].name} vs ${TEAMS[1].name}`);
  demo.start();

  await new Promise((resolve) => { server.listen(config.port, config.host, resolve); });
  const { port } = server.address();
  console.log(`Krikbuzz Live listening on http://${config.host}:${port} (LLM ${llm.enabled ? 'on' : 'off'})`);

  async function close() {
    registry.stopAll();
    hub.close();
    await new Promise((resolve) => { server.close(resolve); });
    await mongoose.disconnect();
  }

  return { server, port, registry, close };
}

module.exports = { startServer };
