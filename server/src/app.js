// Builds the Express app: API routes, then the built React client.
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { createAuth } = require('./middleware/auth');
const { createAuthRouter } = require('./routes/auth');
const { createMatchesRouter } = require('./routes/matches');
const { UPCOMING, TOURNAMENT } = require('./lib/teams');

const CLIENT_DIST = path.join(__dirname, '..', '..', 'client', 'dist');

function createApp({ config, registry, hub, llm }) {
  const app = express();
  const auth = createAuth(config.jwtSecret);

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind the host's load balancer, so req.ip is the real client

  // A few safe default headers.
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  const demoFan = (config.seedUsers || []).find((user) => user.role === 'fan');
  app.use('/api/auth', createAuthRouter({ auth, demoFanEmail: demoFan ? demoFan.email : null }));
  app.use('/api/matches', createMatchesRouter({ auth, registry, hub, llm }));
  // Upcoming fixtures for the home and matches pages (display only; see lib/teams.js).
  app.get('/api/fixtures', (req, res) => {
    const day = 24 * 60 * 60 * 1000;
    const upcoming = UPCOMING.map(({ daysAhead, utcHour, ...fixture }) => {
      const start = new Date(Date.now() + daysAhead * day);
      start.setUTCHours(utcHour, 0, 0, 0);
      return { ...fixture, startsAt: start.toISOString() };
    });
    res.json({ tournament: TOURNAMENT, upcoming });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // In production the same server also serves the React build, so the page,
  // the API and the WebSocket share one origin (no CORS needed).
  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST, { maxAge: '1h', index: false }));
    app.get('*', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  // Error handler: must have 4 arguments for Express to treat it as one.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
    console.error(`${req.method} ${req.path} failed:`, error);
    res.status(500).json({ error: 'Something went wrong on our side' });
  });

  return app;
}

module.exports = { createApp };
