import { useState } from 'react';
import PlayerArt from '../components/PlayerArt.jsx';
import { Link } from '../router.jsx';

const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'batters', label: 'Batters', test: (player) => player.role === 'Batter' || player.role === 'Wicketkeeper' },
  { id: 'bowlers', label: 'Bowlers', test: (player) => player.role === 'Bowler' },
  { id: 'allrounders', label: 'All-rounders', test: (player) => player.role === 'All-rounder' },
];

function Stat({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

// `players` is null while loading, an array once loaded.
export default function Players({ players, error, onRetry }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');

  const active = FILTERS.find((f) => f.id === filter);
  const search = query.trim().toLowerCase();
  const shown = (players || []).filter((player) => (
    active.test(player) && (!search || player.name.toLowerCase().includes(search) || player.team.toLowerCase().includes(search))
  ));

  return (
    <div className="page">
      <div className="page-head">
        <h1>Players and stats</h1>
        <p className="muted">Figures are from the match being played right now and update as it goes.</p>
      </div>

      <div className="toolbar">
        <label className="visually-hidden" htmlFor="player-search">Search players or teams</label>
        <input
          id="player-search"
          type="search"
          className="input"
          placeholder="Search a player or team"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="filters" role="group" aria-label="Filter by role">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className="filter" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="state state-error" role="alert">
          <p>We could not load the players. {error}</p>
          <button type="button" className="btn btn-primary" onClick={onRetry}>Try again</button>
        </div>
      )}

      {!players && !error && (
        <div className="card-grid" role="status">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton card-skeleton" />)}
          <p className="visually-hidden">Loading players…</p>
        </div>
      )}

      {players && shown.length === 0 && <p className="empty">No players match that search.</p>}

      {players && shown.length > 0 && (
        <ul className="card-grid">
          {shown.map((player) => (
            <li key={player.name} className="player-card" style={{ '--team': player.color }}>
              <div className="player-art">
                <PlayerArt name={player.name} color={player.color} number={player.number} role={player.role} />
                <span className="team-badge" style={{ background: player.color }}>{player.teamShort}</span>
              </div>
              <div className="player-body">
                <p className="player-role">{player.role}</p>
                <h2 className="player-name">
                  <Link to={`/players/${player.slug}`} className="card-link">{player.name}</Link>
                </h2>
                <p className="player-team">{player.team}</p>
                <dl className="player-stats">
                  <Stat label="Runs" value={player.batting ? player.batting.runs : '–'} />
                  <Stat label="SR" value={player.batting ? player.batting.strikeRate.toFixed(1) : '–'} />
                  <Stat label="Wkts" value={player.bowling ? player.bowling.wickets : '–'} />
                  <Stat label="Econ" value={player.bowling ? player.bowling.economy.toFixed(2) : '–'} />
                </dl>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
