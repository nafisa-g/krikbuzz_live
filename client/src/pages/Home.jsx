import { useState } from 'react';
import { Link } from '../router.jsx';
import { useMosaic } from '../images.js';
import Photo from '../components/Photo.jsx';
import { LiveCard, UpcomingCard } from '../components/MatchCards.jsx';

const WALL_ROWS = 8;
const TILES_PER_ROW = 18;

// The photo names for one row of the wall. Each row starts further along the
// list than the row above, so the same picture never stacks up, and cycles
// through the available photos to fill the row. The row is then repeated
// twice so the sideways scroll can loop without a visible jump.
function wallRow(names, rowIndex) {
  const once = Array.from({ length: TILES_PER_ROW }, (_, i) => (
    names.length > 0 ? names[(rowIndex * 7 + i) % names.length] : null
  ));
  return [...once, ...once];
}

const MOMENTS = [
  { photo: 'stumps', tag: 'Wicket', title: 'Middle stump, gone' },
  { photo: 'big-six', tag: 'Six', title: 'Into the second tier' },
  { photo: 'diving-catch', tag: 'Catch', title: 'One hand, full stretch' },
  { photo: 'keeper', tag: 'Stumping', title: 'Lightning behind the stumps' },
  { photo: 'run-out-dive', tag: 'Run out', title: 'Home by an inch' },
  { photo: 'umpire-six', tag: 'Six', title: 'Both arms up' },
  { photo: 'gully-cricket', tag: 'Gully cricket', title: 'Where it all starts' },
  { photo: 'trophy', tag: 'Final', title: 'Champions' },
];

const FEATURES = [
  {
    photos: ['fast-bowler', 'ball'],
    icon: 'M13 2 4 14h7l-1 8 9-12h-7z',
    title: 'Ball by ball, in under a second',
    text: 'The score, the over and the commentary move together the moment the ball is bowled. Lose signal and you pick up exactly where the match is.',
  },
  {
    photos: ['helmet-portrait', 'big-six', 'test-batter'],
    icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    title: 'Call the next over',
    text: 'Five runs or fewer, six to ten, or eleven and more? Lock in a pick before every over, bank points when you are right and climb the leaderboard.',
  },
  {
    photos: ['crowd', 'wicket-huddle'],
    icon: 'M4 4h16v12H8l-4 4z',
    title: 'Chat with the stands',
    text: 'Every boundary and every wicket lands in a fan chat that moves as fast as the game does, with AI moderation keeping it friendly.',
  },
  {
    photos: ['fan-phone', 'stadium-night'],
    icon: 'M12 2l2.2 6.2L20 10l-5.8 1.8L12 18l-2.2-6.2L4 10l5.8-1.8zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z',
    title: 'Ask the match',
    text: 'Who is the top scorer? What is the required rate? How did the last wicket fall? Ask in plain words and get the answer from the ball-by-ball data.',
  },
];

export default function Home({ match, balls, fixtures }) {
  // People who prefer reduced motion start with the wall paused.
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const tournament = match.tournament ? match.tournament.name : 'Krikbuzz Live';
  const photos = useMosaic();

  const featurePhotos = FEATURES.map((feature) => photos.first(feature.photos));
  const fixturePhotos = (fixtures || []).map((fixture) => photos.first([fixture.image, 'pitch-dusk']));

  return (
    <>
      <section className="hero">
        <div className={`wall${paused ? ' wall-paused' : ''}`} aria-hidden="true">
          <div className="wall-inner">
            {Array.from({ length: WALL_ROWS }, (_, row) => (
              <div key={row} className={`wall-row ${row % 2 === 0 ? 'wall-left' : 'wall-right'}`}>
                {wallRow(photos.names, row).map((name, index) => (
                  <span key={index} className="wall-tile"><Photo src={photos.small(name)} lazy={false} /></span>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="hero-shade" aria-hidden="true" />

        <button type="button" className="wall-toggle" onClick={() => setPaused((value) => !value)} aria-pressed={paused}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={paused ? 'M8 5v14l11-7z' : 'M7 5h3v14H7zm7 0h3v14h-3z'} />
          </svg>
          {paused ? 'Play background' : 'Pause background'}
        </button>

        <div className="hero-body">
          <p className="hero-eyebrow">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 4h10v3a5 5 0 0 1-10 0zM4 5h3v3a3 3 0 0 1-3-3zm13 0h3a3 3 0 0 1-3 3zM10 14h4v4h3v2H7v-2h3z" /></svg>
            {tournament} · the match is live
          </p>
          <h1 className="hero-title">
            Every ball.<br />
            <span className="accent">The second</span> it<br />
            happens.
          </h1>
          <p className="hero-text">
            Live scores, ball-by-ball commentary, predictions, fan chat and answers to anything you ask, all on one
            screen you'll keep open through the whole match.
          </p>
          <div className="hero-actions">
            <Link to={`/match/${match.id}`} className="btn btn-primary btn-lg btn-glow">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7.8 7.8a6 6 0 0 0 0 8.4l1.4-1.4a4 4 0 0 1 0-5.6zm8.4 0-1.4 1.4a4 4 0 0 1 0 5.6l1.4 1.4a6 6 0 0 0 0-8.4z" /></svg>
              Watch live now
            </Link>
            <Link to="/matches" className="btn btn-dark btn-lg">All matches <span aria-hidden="true">›</span></Link>
          </div>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">On right now</h2>
        <LiveCard match={match} balls={balls} />
      </section>

      <section className="section section-bleed" aria-labelledby="moments-title">
        <h2 id="moments-title" className="section-title section-pad">Moments you live for</h2>
        <ul className="moments" tabIndex={0} aria-label="Moments you live for, scrolls sideways">
          {MOMENTS.map((moment) => (
            <li key={moment.title} className="moment">
              <Photo src={photos.small(moment.photo)} />
              <span className="moment-shade" aria-hidden="true" />
              <p className="moment-text">
                <span className="eyebrow">{moment.tag}</span>
                <span className="moment-title">{moment.title}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h2 className="section-title">One screen for the whole match</h2>
        <ul className="features">
          {FEATURES.map((feature, index) => (
            <li key={feature.title} className="feature">
              <Photo src={photos.large(featurePhotos[index])} />
              <span className="feature-shade" aria-hidden="true" />
              <div className="feature-body">
                <span className="feature-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false"><path d={feature.icon} /></svg>
                </span>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Coming up</h2>
          <Link to="/matches" className="link">Full schedule</Link>
        </div>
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

      <section className="cta">
        <Photo src={photos.large(photos.first(['stadium-night', 'crowd']))} />
        <div className="cta-shade" aria-hidden="true" />
        <div className="cta-body">
          <h2>The next ball is seconds away</h2>
          <p>Step into the match centre and call the over before it's bowled.</p>
          <Link to={`/match/${match.id}`} className="btn btn-primary btn-lg btn-glow">Watch live now</Link>
        </div>
      </section>
    </>
  );
}
