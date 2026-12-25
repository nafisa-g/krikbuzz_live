# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over-by-over predictions with a leaderboard, moderated fan chat, and "Ask the match".

- **Live link:** _add your deployed URL here_
- **Stack:** React (Vite) · Node.js + Express · `ws` WebSockets · MongoDB (Mongoose) · any OpenAI-compatible LLM (Groq, OpenRouter, Gemini)
- **Design notes:** see [ARCHITECTURE.md](ARCHITECTURE.md)

## Pages

| Path | Page |
| --- | --- |
| `/` | Home: moving photo wall, the live match card, moments, feature cards, upcoming fixtures |
| `/matches` | Live now, coming up and results, with a status filter and the head-to-head record |
| `/match/demo` | Live Match Centre: score header, ball-by-ball commentary, highlights, full scorecard, prediction widget, fan chat, leaderboard, Ask the match |
| `/teams` | The two teams, Royals and Titans |
| `/teams/<team>` | One squad grouped by role: photo, age, batting hand, bowling style, matches, runs, wickets |
| `/players` | Players and stats, with search and role filters |
| `/players/<name>` | One player's profile: this match, career totals, head-to-head records |
| `/leaderboard` | Fans ranked by prediction points |
| `/login` | Log in, sign up, or one-click "Continue as Demo Fan" |
| `/admin` | Admin only: start, pause and reset the simulator, force a ball, moderation queue |

## What it does

A simulator bowls a ball roughly every 2.5 seconds into an always-live match with id `demo`, looping forever. Each ball is stored with an increasing sequence number and pushed to every connected fan over a WebSocket. A fan who loses network reconnects with the last sequence number they saw and receives every missed ball, in order, before live ones.

## Run it locally

You need Node.js 22 or newer. A database is optional for local development: if `MONGODB_URI` is not set, the server starts a temporary in-memory MongoDB (its data is lost on restart). The live site needs a real one, such as a free MongoDB Atlas cluster.

```bash
npm install                 # installs server and client (npm workspaces)
cp .env.example .env        # then fill in JWT_SECRET and the seed accounts (Windows: copy .env.example .env)
npm run dev                 # starts both: API + WebSocket on http://127.0.0.1:4000, React on http://127.0.0.1:5173
```

`npm run dev:server` and `npm run dev:client` start them one at a time. In development, if the database in `MONGODB_URI` cannot be reached, the server prints the reason and carries on with the in-memory database.

To run the production build the way the host does:

```bash
npm run build               # builds client/dist
npm start                   # one server: page, API and WebSocket on port 4000
```

The app works without an LLM key: commentary uses templates, "Ask the match" uses its built-in answers, and moderation uses the word list. Add `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` to switch the AI on.

## Environment variables

All of them are listed with comments in [.env.example](.env.example). The ones you must set:

| Variable | What it is |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Long random string used to sign login tokens |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Admin account created at startup |
| `DEMO_FAN_EMAIL`, `DEMO_FAN_PASSWORD` | Fan test account created at startup |
| `HOST` | Leave unset locally (binds to `127.0.0.1`). On the host platform set `0.0.0.0` |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | Optional. Any OpenAI-compatible chat completions API |

## Test logins

_Fill these in with the seed accounts you set on the live deployment._

| Role | Email | Password |
| --- | --- | --- |
| Fan | _your `DEMO_FAN_EMAIL`_ | _your `DEMO_FAN_PASSWORD`_ |
| Admin | _your `ADMIN_EMAIL`_ | _your `ADMIN_PASSWORD`_ |

## API contract

| Method and path | Auth | Notes |
| --- | --- | --- |
| `GET /api/health` | none | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email,password,name}` | none | `201 { token, user }`. `409` if the email exists |
| `POST /api/auth/login` `{email,password}` | none | `200 { token, user }`. `401` on wrong details |
| `GET /api/matches` | none | `{ matches: [...] }` |
| `GET /api/matches/:id` | none | `{ match }` with the current scoreboard |
| `GET /api/matches/:id/balls?since=<seq>` | none | `{ balls: [...] }`: every ball after `seq`, in order |
| `WS /ws?matchId=<id>&since=<seq>` | none | Each ball is JSON with `"type": "ball"` and an increasing integer `"seq"` |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | fan | `201`. `409` if locked or already predicted. Buckets: `0-5`, `6-10`, `11+` |
| `GET /api/matches/:id/predictions/me` | fan | The fan's picks for the current match |
| `GET /api/matches/:id/leaderboard` | none | `{ leaderboard: [...] }` |
| `GET /api/matches/:id/chat` | none | Last 50 messages |
| `POST /api/matches/:id/chat` `{text}` | fan | `201`. `429` over 5 messages per 10 s. `422` if moderation blocks it |
| `POST /api/matches/:id/ask` `{question}` | optional | `{ answer, source }` where source is `data`, `ai` or `refused` |
| `POST /api/matches/:id/simulate` `{action, outcome?, commentary?}` | **admin** | `ball` (default), `start`, `pause`/`stop` or `reset`. `outcome` forces `four`, `six`, `wicket`, `dot`, `single` or `wide`. `401` without a token, `403` for a fan |
| `POST /api/auth/demo` | none | Logs in the seeded demo fan account (fan role only) |
| `GET /api/matches/:id/players` | none | Both squads: profile (age, bats, bowls), career totals, and figures for the current match |
| `GET /api/matches/:id/players/:slug` | none | One player: this match, career totals, head-to-head against each opponent |
| `GET /api/matches/:id/predictions/stats?innings=&over=` | none | How many fans picked each bucket |
| `GET /api/matches/:id/chat/flagged` | **admin** | Messages blocked by moderation |
| `GET /api/fixtures` | none | Upcoming fixtures (display only) |

Other WebSocket message types: `commentary` (AI line for an earlier ball), `over` (an over ended), `leaderboard`, `chat`, `summary`, `predictionStats`, `simulator` and `reset`.

Over numbers are 1-based: the first over of an innings is over 1. Send the token as `Authorization: Bearer <token>`.

## Design and images

The look (night-match theme, Anton headlines, orange accent, the moving photo wall) follows a design first generated in Lovable (source kept separately) and rebuilt here by hand in plain React and CSS, wired to the real API.

Photos come from two places (`client/src/images.js`):

1. `client/public/mosaic`, for the names listed in `photos.json` there. These are served by this app.
2. For any other photo, the copy hosted with the original Lovable project.

To make the app fully self-contained, download every photo once and commit the files:

```bash
node scripts/fetch-images.mjs      # saves all photos into client/public/mosaic and lists them in photos.json
```

Player portraits are drawn by the app (`client/src/components/PlayerArt.jsx`). The teams and players are fictional because the match is simulated.

## Tests

```bash
npm test                    # unit tests: scoring, predictions, rate limit, simulator, AI guardrails, WebSocket hub
npm run test:contract       # starts the real server on a throwaway MongoDB and calls the contract
```

The contract tests use `mongodb-memory-server`, which downloads a MongoDB binary on first run. To use your own test database instead, set `MONGODB_URI_TEST`.

## Deploying (free tiers)

One web service runs everything (page, API, WebSocket), so there is no CORS setup.

1. **Database:** create a free MongoDB Atlas cluster, add a database user, allow access from anywhere, copy the connection string.
2. **Server:** create a web service on a host that supports WebSockets on long-running processes (for example Render). Build command `npm install --include=dev && npm run build` (the client build needs the dev dependencies), start command `npm start`, health check path `/api/health`.
3. **Environment:** set `NODE_ENV=production`, `HOST=0.0.0.0`, `MONGODB_URI`, `JWT_SECRET`, the seed accounts and the LLM variables.
4. **Keep it awake:** free web services usually sleep after a few minutes without incoming traffic, and waking takes about a minute. Point a free uptime monitor at `/api/health` every 5 minutes so the live link is always warm.

## Feature status

| Requirement | Status | Where |
| --- | --- | --- |
| M1 Auth and roles | Built | `server/src/routes/auth.js`, `middleware/auth.js` |
| M2 Live feed and scoreboard | Built | `lib/simulator.js`, `lib/scoreboard.js`, `engine.js` |
| M3 Realtime fan-out and reconnect replay | Built | `hub.js`, `client/src/useMatchSocket.js` |
| M4 Predictions and leaderboard | Built | `lib/predictions.js`, `routes/matches.js`, `engine.js` |
| M5 Chat, rate limit, moderation | Built | `lib/rateLimiter.js`, `lib/moderation.js` |
| M6 AI commentary and Ask the match | Built | `lib/commentary.js`, `lib/ask.js`, `lib/grounding.js` |
| M7 Product quality | Built | `client/src` (six pages, see above) |
| Live field: the ground from above, every scoring shot drawn, the latest ball animated | Built | `client/src/components/FieldView.jsx`, `angle` on each ball |
| Highlights tab: worm chart, runs-per-over chart (tap an over to see its balls), wickets, sixes and fours | Built | `client/src/components/HighlightsTab.jsx` |
| Win probability from 200 simulated finishes of the match, sent with every ball | Built | `server/src/lib/winProbability.js` |
| Player profiles with career totals and head-to-head records | Built | `client/src/pages/PlayerProfile.jsx`, `playercareers` collection |
| Admin control panel and moderation queue | Built | `client/src/pages/Admin.jsx`, `routes/matches.js` |
| G1 Two instances with Redis pub/sub | Not built (design in ARCHITECTURE.md) | |
| G2 AI innings summary with 3 highlights | Built | `engine.js` `summariseInnings` |
| Bonus (push, PWA, voice) | Not built | |

### Known limits

- AI commentary is only requested while at least one fan is connected, and inside a per-minute and per-day budget, to stay within a free LLM tier. Balls outside that get a template line (marked `commentarySource: "template"`).
- An admin pause of the demo match ends by itself after one minute, so the live link cannot be left stopped.
- Win probability is not a trained machine-learning model: there is no archive of real matches to train one on. The server plays the rest of the match 200 times with the simulator and reports how often the batting side wins (`lib/winProbability.js`).
- Every match is a T20 in one tournament, so there is no format or series filter; the Matches page filters by status instead.
- Career totals count finished matches only, and head-to-head figures cover the current match and the one before it (older balls are deleted).
- Photos not yet downloaded into `client/public/mosaic` load from the Lovable project's hosting; run the fetch script to remove that dependency.
- Upcoming fixtures are display-only; the one match that is played is the simulated `demo` match.
- A server restart starts a fresh demo match instead of resuming the old one. Sequence numbers still keep increasing.
- Rate limits and LLM budgets are held in memory, so they are per server instance.

## AI usage log

_Keep this honest and up to date; the walkthrough starts from it._

| Date | Tool | What it was used for | What I changed or checked myself |
|---|---|---|---|
| 21 Dec | Claude | First version of the server, client, tests and these docs | Set up the Groq key and MongoDB Atlas in `.env`, ran the app locally and tested it, created the GitHub repo |
| 22 Dec | Claude | Step-by-step guidance for changing the database password | Changed the MongoDB Atlas database user password, updated `.env` and ran the app locally to check it starts |
| 23 Dec | Claude | Guidance for filling in the 21 Dec entry of this log | Opened the project in VS Code, wrote the 21 Dec row and pushed the commit; no code changes |
| 24 Dec | Claude | Checking what is still pending before the 27 Dec deadline (Render deploy) | Reviewed the README and updated this log; no code changes today |
| 25 Dec | Claude / ChatGPT | Learning frontend concepts  | Studied frontend concepts, ; no project code changes |
