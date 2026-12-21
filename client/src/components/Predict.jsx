import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';
import { nextPredictableOver } from '../matchState.js';

const BUCKETS = [
  { id: '0-5', label: '0 to 5', note: 'Tight over' },
  { id: '6-10', label: '6 to 10', note: 'Steady' },
  { id: '11+', label: '11 or more', note: 'Big over' },
];

export default function Predict({ matchId, user, match, lastBall, overResult, stats, onStats }) {
  const [mine, setMine] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(null); // bucket id being saved

  const next = nextPredictableOver(lastBall, match);
  const nextKey = next ? `${next.innings}-${next.over}` : null;

  const loadMine = useCallback(async () => {
    if (!user) { setMine([]); return; }
    try {
      const data = await api(`/api/matches/${matchId}/predictions/me`);
      setMine(data.predictions);
    } catch {
      // Keep whatever we had; the list refreshes after the next over.
    }
  }, [matchId, user]);

  // Reload my predictions on login and shortly after each over is scored.
  useEffect(() => {
    const timer = setTimeout(loadMine, overResult ? 800 : 0);
    return () => clearTimeout(timer);
  }, [loadMine, overResult]);

  // When the over to predict changes, fetch how the crowd has voted so far.
  // After that, new votes arrive over the WebSocket.
  useEffect(() => {
    if (!nextKey) return;
    const [innings, over] = nextKey.split('-');
    api(`/api/matches/${matchId}/predictions/stats?innings=${innings}&over=${over}`)
      .then((data) => onStats({ type: 'predictionStats', ...data }))
      .catch(() => {});
  }, [matchId, nextKey, onStats]);

  async function choose(bucket) {
    setError(null);
    setSaving(bucket);
    try {
      await api(`/api/matches/${matchId}/predictions`, { method: 'POST', body: { ...next, bucket } });
      await loadMine();
    } catch (err) {
      setError(err.message);
      if (err.status === 409) loadMine();
    } finally {
      setSaving(null);
    }
  }

  const already = next && mine.find((p) => p.innings === next.innings && p.over === next.over);
  const counts = (nextKey && stats[nextKey]) || {};
  const total = BUCKETS.reduce((sum, bucket) => sum + (counts[bucket.id] || 0), 0);

  const scored = mine.filter((p) => p.status === 'scored');
  const points = scored.reduce((sum, p) => sum + p.points, 0);
  const correct = scored.filter((p) => p.points === 10).length;

  return (
    <>
      <div className="predict-head">
        <div>
          <h2 className="card-heading">Call the next over</h2>
          <p className="muted">Pick the runs before the over starts. 10 points if you are right, 3 if you are one bucket out.</p>
        </div>
        <p className="predict-points"><strong>{points}</strong><span className="label">Points</span></p>
      </div>

      {!next && <p className="empty">The match is finishing. Predictions open again when the next match starts.</p>}

      {next && (
        <fieldset className="predict" disabled={!user || Boolean(already) || Boolean(saving)}>
          <legend>
            How many runs in over {next.over}{next.innings === 2 ? ' of the chase' : ''}?
          </legend>
          <div className="buckets">
            {BUCKETS.map((bucket) => {
              const share = total > 0 ? Math.round(((counts[bucket.id] || 0) * 100) / total) : 0;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  className={`bucket${already?.bucket === bucket.id ? ' bucket-picked' : ''}`}
                  aria-pressed={already?.bucket === bucket.id}
                  onClick={() => choose(bucket.id)}
                >
                  <span className="bucket-fill" style={{ height: `${share}%` }} aria-hidden="true" />
                  <span className="bucket-label">{bucket.label}</span>
                  <span className="bucket-note">{saving === bucket.id ? 'Saving…' : bucket.note}</span>
                  {total > 0 && <span className="bucket-share">{share}% of fans</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {next && (
        <p className="hint">
          {!user && <><Link to="/login" className="link">Log in</Link> to make your pick. </>}
          {user && already && `You picked ${already.bucket} for over ${next.over}. It locks when the over starts. `}
          {user && !already && 'No pick yet. Tap a bucket to play. '}
          {total > 0 && `${total} ${total === 1 ? 'fan has' : 'fans have'} picked.`}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      {overResult && (
        <p className="over-result" role="status">
          Over {overResult.over} went for {overResult.runs} {overResult.runs === 1 ? 'run' : 'runs'} ({overResult.bucket}).
        </p>
      )}

      <dl className="stat-tiles">
        <div><dt>Played</dt><dd>{scored.length}</dd></div>
        <div><dt>Correct</dt><dd>{correct}</dd></div>
        <div><dt>Waiting</dt><dd>{mine.filter((p) => p.status === 'open').length}</dd></div>
      </dl>

      {user && mine.length > 0 && (
        <ul className="picks" aria-label="Your picks this match">
          {mine.slice(0, 6).map((p) => (
            <li key={`${p.innings}-${p.over}`}>
              <span>Inn {p.innings}, over {p.over}: <strong>{p.bucket}</strong></span>
              {p.status === 'scored'
                ? <span className={`points points-${p.points}`}>{p.actualRuns} runs · +{p.points}</span>
                : <span className="muted">{p.status === 'void' ? 'Cancelled' : 'Waiting'}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
