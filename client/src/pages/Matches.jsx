import { useState } from 'react';
import { LiveCard, RESULT_PHOTOS, ResultCard, UpcomingCard } from '../components/MatchCards.jsx';
import { useMosaic } from '../images.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'results', label: 'Results' },
];

export default function Matches({ match, balls, fixtures }) {
  const [filter, setFilter] = useState('all');
  const show = (section) => filter === 'all' || filter === section;
  const [home, away] = match.teamInfo || [];
  const record = match.record || { home: 0, away: 0, ties: 0 };
  const results = [...(match.history || [])].reverse();
  const photos = useMosaic();
  const resultPhotos = results.map((_, index) => RESULT_PHOTOS[index % RESULT_PHOTOS.length]);
  const fixturePhotos = (fixtures || []).map((fixture) => photos.first([fixture.image, 'pitch-dusk']));

  return (
    <div className="page">
      <div className="page-head">
        <p className="eyebrow">{match.tournament ? match.tournament.name : 'Krikbuzz Live'}</p>
        <h1>Matches</h1>
        <p className="muted">Every match in this tournament is a {match.format || 'T20'}: 20 overs a side.</p>
      </div>

      <div className="filters" role="group" aria-label="Show matches by status">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="filter" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {show('live') && (
      <section className="block">
        <h2 className="block-title">Live now</h2>
        <LiveCard match={match} balls={balls} />
      </section>
      )}

      {show('upcoming') && (
      <section className="block">
        <h2 className="block-title">Coming up</h2>
        {fixtures === null && (
          <div className="fixture-grid" role="status">
            {[1, 2, 3, 4].map((n) => <div key={n} className="skeleton fixture-skeleton" />)}
            <p className="visually-hidden">Loading fixtures…</p>
          </div>
        )}
        {fixtures && fixtures.length === 0 && <p className="empty">No fixtures announced yet.</p>}
        {fixtures && fixtures.length > 0 && (
          <ul className="fixture-grid">
            {fixtures.map((fixture, index) => <UpcomingCard key={fixture.id} fixture={fixture} photo={fixturePhotos[index]} />)}
          </ul>
        )}
      </section>
      )}

      {show('results') && (
      <section className="block">
        <h2 className="block-title">Results</h2>
        {home && away && (
          <p className="record">
            Head to head: <strong>{home.name} {record.home}</strong> · <strong>{away.name} {record.away}</strong>
            {record.ties > 0 ? ` · ${record.ties} tied` : ''}
          </p>
        )}
        {results.length === 0 ? (
          <p className="empty">No finished matches yet. The first result appears here when the live match ends.</p>
        ) : (
          <ul className="fixture-grid fixture-grid-3">
            {results.map((game, index) => <ResultCard key={game.cycle} game={game} photo={resultPhotos[index]} />)}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}
