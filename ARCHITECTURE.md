# Architecture

## Diagram

```mermaid
flowchart LR
  subgraph Browser["Fan's phone (React)"]
    UI[Scoreboard, feed, predict, chat, ask]
    WSC[useMatchSocket<br/>remembers last seq]
  end

  subgraph Node["One Node.js process"]
    API[Express API<br/>auth, matches, predictions, chat, ask]
    HUB[WebSocket hub<br/>one room per match]
    ENG[Match engine<br/>timer, one per match]
    SIM[Ball simulator<br/>pure functions]
    AI[AI layer<br/>commentary, ask, moderation<br/>+ grounding check]
  end

  DB[(MongoDB<br/>users, matches, balls,<br/>predictions, chat)]
  LLM[[LLM API]]

  UI -- HTTPS JSON --> API
  WSC -- "/ws?matchId&since" --> HUB
  ENG --> SIM
  ENG -- "1. store ball" --> DB
  ENG -- "2. broadcast ball" --> HUB
  ENG -. "3. later: commentary, scoring, summary" .-> AI
  API --> DB
  API --> AI
  API -- chat --> HUB
  HUB -- "replay: balls after seq" --> DB
  AI --> LLM
```

One process serves the built React app, the JSON API and the WebSocket on the same origin.

## How a ball travels

1. A timer in `engine.js` fires (every 2.5 s by default, never slower than 3 s).
2. `simulator.js` produces the next delivery and the score after it. It is pure logic with no I/O.
3. The engine gives the ball the next `seq`, adds a template commentary line, and **saves it to MongoDB**.
4. Only after the save does it call `hub.broadcast`, which sends the ball to every socket in the match's room. The JSON is built once and reused for every client.
5. Without waiting, the engine then starts the slow jobs: ask the LLM for a better commentary line, score predictions if the over ended, write a summary if the innings ended. None of these can delay the next ball.

Store-then-broadcast matters: a fan can never be shown a ball that a later replay would not contain.

## How a reconnecting fan gets missed balls

The client keeps the `seq` of the last ball it received. Every connection, including the first, is `/ws?matchId=demo&since=<seq>`.

On the server (`hub.js`):

1. The client joins the room immediately, flagged `replaying`. Live messages that arrive now go into a queue for that client.
2. The hub reads every ball with `seq > since` from MongoDB, sorted by `seq`, and sends them.
3. It sends the queued messages, skipping any ball already sent.
4. It clears `replaying`. From here the client gets live messages directly.

Each client has a `lastSeq`; a ball is only sent if its `seq` is higher. That single rule guarantees order and no duplicates, including when a ball is bowled in the middle of the replay (there is a unit test for exactly that case). Joining the room **before** reading the database is what guarantees no gaps.

The client adds: reconnect with exponential backoff and jitter, an immediate reconnect when the phone comes back online or the tab becomes visible, and its own duplicate check.

`GET /api/matches/:id/balls?since=` returns the same data over HTTP.

## Data model

| Collection | Key fields | Indexes | Notes |
| --- | --- | --- | --- |
| `users` | email, name, passwordHash, role | unique `email` | Role is `fan` or `admin`. Passwords hashed with scrypt and a per-user salt |
| `matches` | `_id` (e.g. `demo`), title, teams, cycle, cycleStartSeq, summaries, history | | One document per match. `history` keeps the last 6 finished runs for the home page |
| `balls` | matchId, **seq**, cycle, innings, over, ball, batter, bowler, runs, extras, extraType, legal, wicket, score, commentary, ts | unique `(matchId, seq)` | One document per delivery. `score` is the scoreboard after this ball |
| `predictions` | matchId, cycle, userId, innings, over, bucket, status, actualRuns, points | unique `(matchId, cycle, userId, innings, over)` | The unique index is what stops double predictions |
| `playercareers` | `_id` (player name), team, matches, runs, ballsFaced, outs, highScore, ballsBowled, runsConceded, wickets | | Running totals, updated once when a match ends with one `bulkWrite` of `$inc` |
| `chatmessages` | matchId, userId, userName, text, flagged, flaggedBy, createdAt | `(matchId, createdAt)`, 7-day TTL | Old chat deletes itself. `flagged` messages were blocked: never broadcast, shown only in the admin queue |

**Sequence numbers.** `seq` increases by 1 per ball per match and never resets. The demo match loops, so each run through is a `cycle`; `seq` carries on across cycles. The scoreboard, predictions and "Ask the match" all work on the current cycle.

**Scorecard.** Overs count legal balls only: wides and no-balls add runs but not balls. `scoreboard.js` holds this maths and is unit-tested; a simulator test recomputes the score from scratch after every ball of several full matches and compares.

## Predictions

- A fan can predict any over that has not started. An over starts when its first ball is bowled. `isLocked` compares the prediction to the engine's current position.
- The check runs before the insert and again after it, in case the over started during the write; if so the prediction is removed and the fan gets `409`.
- The unique index rejects a second prediction for the same over (`409`), even for two simultaneous requests.
- When an over ends the engine scores all open predictions for it: 10 points for the right bucket, 3 for a neighbouring bucket. It then broadcasts the new leaderboard.
- If an innings ends mid-over, that partial over is scored on the runs it had.

## How the AI is stopped from inventing stats

Three rules, in `lib/grounding.js`, `lib/ask.js` and `lib/commentary.js`.

1. **The model only sees our data.** Commentary gets a handful of fields from one ball. "Ask the match" gets a `facts` object computed from stored balls by `stats.js` (scores, batters, bowlers, overs, chase). The model is told to use nothing else and to reply `REFUSE` when the facts cannot answer.
2. **Common questions never reach the model.** "Who is the top scorer?", the score, run rate, wickets, best bowler and similar are answered by plain code from the facts.
3. **Every AI reply is checked before it is shown.** `isGrounded` extracts every number in the reply and requires each one to exist in the data the model was given. Commentary is also rejected if it says "six", "four" or "wicket" when the ball was not one. A reply that fails is discarded: commentary falls back to the template, "Ask the match" refuses.

Limit worth knowing: the check proves a number exists in the data, not that it is attached to the right player. It catches invented numbers, not every possible mix-up.

The LLM client never throws: on timeout, error or exhausted budget it returns `null`, and every caller has a non-AI fallback.

## Chat

`POST /chat` → validate → rate limit (sliding window, 5 per 10 s per user, `429`) → moderation (`422`) → save → broadcast. Moderation is a local word list first, then the LLM for abuse without swear words. If the LLM is unavailable the message is allowed as long as the word list passed it.

## Win probability

There is no archive of real matches here to train a model on, so the win chance is worked out by simulation. After every ball the engine copies the match state and plays the rest of the match 200 times with the same simulator that drives the live match, then reports the share of those finishes the batting side won (`lib/winProbability.js`). It takes about 10 ms per ball, runs on the copy only, and the result is stored on the ball (`winChance`, `projected`) so replayed balls show the same number. Trade-off: it runs on the main thread; at a much shorter ball interval or many live matches it would move to a worker thread.

## Frontend

Six pages share one WebSocket and one reducer (`matchState.js`), held in `App.jsx`, so moving between pages never reconnects or loses the feed. Routing is a 40-line history router (`router.jsx`) instead of a library. Batter and bowler figures on the scorecard are computed in the browser from the balls it already holds; the Players page asks the server, which computes them from stored balls. The Teams pages use the same `/players` response grouped by team; each player's age, batting hand and bowling style come from one table in `server/src/lib/teams.js`, and matches, runs and wickets are that table's fixed earlier-season figures plus the stored career totals from this tournament.

The admin page is only a set of buttons. The protection is on the server: `POST /simulate` and `GET /chat/flagged` check the role read from the database and answer `403` otherwise.

## Trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| One Node process for page, API and WebSocket | Simple to deploy on a free tier; one origin | No horizontal scaling yet |
| Store the ball, then broadcast | Replay can never have gaps | A database outage pauses the live feed |
| Template commentary first, AI line later | The feed never waits on the LLM | The AI line arrives a moment after the ball |
| AI commentary only while fans are connected, with a budget | Fits a free LLM tier | Some balls keep the template line |
| Replay reads from MongoDB each time | Simple and always correct | A mass reconnect means many queries at once |
| In-memory rate limiter and LLM budget | No extra service | Counts are per instance and reset on restart |
| New demo match after a restart | No complex state recovery | An in-progress match is abandoned |
| Keep only the current and previous cycle of balls | A match looping for weeks fits a 512 MB database | Very old `since` values get only what is still stored |
| Role read from the database on every request | A demoted user loses access at once | One extra query per authenticated request |

## What breaks first at 100,000 fans

In order:

1. **The single process.** One event loop writes each ball to 100,000 sockets, and each socket costs memory and a file descriptor. A small instance runs out long before that. Fix: several hub instances behind a load balancer, with Redis pub/sub carrying each ball from the engine to every instance (good-to-have G1). No sticky sessions are needed because replay state lives in the database.
2. **Reconnect storms.** After a deploy or a network blip, every client reconnects and each one triggers a database range query. Fix: keep the last few hundred balls in memory (or Redis) and replay from there; the client's backoff jitter already spreads the load.
3. **The simulator must stay a single writer.** With several instances, only one may bowl. Fix: a leader lock (Redis or a MongoDB lease), and take `seq` from an atomic counter.
4. **The database tier.** A free cluster allows about 100 operations a second and 500 connections; chat writes and prediction inserts from 100,000 fans exceed that immediately. Fix: a paid tier, batched writes for chat, and a Redis sorted set for the leaderboard instead of an aggregation per over.
5. **Chat fan-out.** Every message goes to every fan, so traffic grows with fans squared. Fix: split fans into rooms of a few thousand, or sample messages.
6. **"Ask the match" LLM calls.** They scale with fans, not balls. Fix: cache answers by (question, latest seq); most fans ask the same few things, which the built-in answers already cover without the LLM.

## Scaling to two instances (G1, not built)

- Engine publishes each message to a Redis channel `match:<id>` instead of calling `hub.broadcast` directly.
- Every instance subscribes and calls its local `hub.broadcast`.
- One instance holds a Redis lock to run the engine; the others only serve fans.
- Replay is unchanged, because it reads stored balls and the per-client `lastSeq` rule removes duplicates.
