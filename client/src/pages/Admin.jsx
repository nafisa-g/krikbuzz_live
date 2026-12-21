import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';

const OUTCOMES = [
  { id: 'four', label: 'FOUR', kind: 'four' },
  { id: 'six', label: 'SIX', kind: 'six' },
  { id: 'wicket', label: 'WICKET', kind: 'wicket' },
  { id: 'single', label: 'Single', kind: 'plain' },
  { id: 'dot', label: 'Dot ball', kind: 'plain' },
  { id: 'wide', label: 'Wide', kind: 'plain' },
];

// The buttons here only call the admin API. The real protection is on the
// server: POST /simulate and GET /chat/flagged answer 403 to anyone who is
// not an admin, whatever this page shows.
export default function Admin({ matchId, user, running }) {
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null); // { kind: 'ok' | 'error', text }
  const [commentary, setCommentary] = useState('');
  const [flagged, setFlagged] = useState(null);

  const isAdmin = user?.role === 'admin';

  const loadFlagged = useCallback(async () => {
    try {
      const data = await api(`/api/matches/${matchId}/chat/flagged`);
      setFlagged(data.messages);
    } catch (err) {
      setMessage({ kind: 'error', text: err.message });
    }
  }, [matchId]);

  // Refresh the moderation queue every 10 seconds while this page is open.
  useEffect(() => {
    if (!isAdmin) return undefined;
    loadFlagged();
    const timer = setInterval(loadFlagged, 10_000);
    return () => clearInterval(timer);
  }, [isAdmin, loadFlagged]);

  if (!isAdmin) {
    return (
      <div className="page page-narrow">
        <div className="state state-error" role="alert">
          <p>This page is for admins only.</p>
          <Link to="/login" className="btn btn-primary">Log in as an admin</Link>
        </div>
      </div>
    );
  }

  async function simulate(body, done) {
    setBusy(body.outcome || body.action);
    setMessage(null);
    try {
      const data = await api(`/api/matches/${matchId}/simulate`, { method: 'POST', body });
      setMessage({ kind: 'ok', text: done(data) });
    } catch (err) {
      setMessage({ kind: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  }

  function bowl(outcome) {
    const body = { action: 'ball', outcome };
    if (commentary.trim()) body.commentary = commentary.trim();
    simulate(body, (data) => {
      setCommentary('');
      return `Bowled ${data.ball.over - 1}.${data.ball.ball}: ${data.ball.commentary}`;
    });
  }

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <h1>Admin control panel</h1>
        <p className="muted">Signed in as {user.email}</p>
      </div>

      <section className="panel" aria-labelledby="admin-sim">
        <h2 id="admin-sim" className="panel-title">Ball simulator</h2>
        <p className="admin-status">
          <span className={`pill ${running === false ? 'pill-reconnecting' : 'pill-live'}`}>
            <span className="pill-dot" aria-hidden="true" />
            {running === false ? 'Paused' : 'Running'}
          </span>
          <span className="muted">One ball every 2.5 seconds. A pause ends by itself after a minute.</span>
        </p>
        <div className="admin-actions">
          <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => simulate({ action: 'start' }, () => 'Simulator started.')}>Start</button>
          <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => simulate({ action: 'pause' }, () => 'Simulator paused.')}>Pause</button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy !== null}
            onClick={() => { if (window.confirm('Abandon this match and start a new one?')) simulate({ action: 'reset' }, () => 'A new match has started.'); }}
          >
            Reset match
          </button>
        </div>
      </section>

      <section className="panel" aria-labelledby="admin-ball">
        <h2 id="admin-ball" className="panel-title">Manual ball</h2>
        <label className="form-label" htmlFor="admin-commentary">Custom commentary line (optional)</label>
        <input
          id="admin-commentary"
          className="input"
          value={commentary}
          maxLength={200}
          placeholder="Leave empty to use the normal commentary"
          onChange={(event) => setCommentary(event.target.value)}
        />
        <div className="admin-outcomes">
          {OUTCOMES.map((outcome) => (
            <button
              key={outcome.id}
              type="button"
              className={`outcome outcome-${outcome.kind}`}
              disabled={busy !== null}
              onClick={() => bowl(outcome.id)}
            >
              {busy === outcome.id ? '…' : outcome.label}
            </button>
          ))}
        </div>
        {message && <p className={message.kind === 'ok' ? 'notice' : 'error'} role="status">{message.text}</p>}
      </section>

      <section className="panel" aria-labelledby="admin-queue">
        <div className="row-head">
          <h2 id="admin-queue" className="panel-title">Moderation queue</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={loadFlagged}>Refresh</button>
        </div>
        {flagged === null && <p className="empty" role="status">Loading blocked messages…</p>}
        {flagged && flagged.length === 0 && <p className="empty">Nothing has been blocked yet.</p>}
        {flagged && flagged.length > 0 && (
          <ul className="queue">
            {flagged.map((item) => (
              <li key={item.id}>
                <p className="queue-meta">
                  <strong>{item.userName}</strong>
                  <span className={`tag tag-${item.flaggedBy === 'ai' ? 'ai' : 'admin'}`}>{item.flaggedBy === 'ai' ? 'Blocked by AI' : 'Blocked by word list'}</span>
                  <span className="muted">{new Date(item.createdAt).toLocaleTimeString()}</span>
                </p>
                <p className="queue-text">{item.text}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
