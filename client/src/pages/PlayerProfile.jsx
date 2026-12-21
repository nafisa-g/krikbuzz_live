import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';
import PlayerArt from '../components/PlayerArt.jsx';

function Stat({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value ?? '–'}</dd>
    </div>
  );
}

// One player's page: this match, career totals across every finished match,
// and how they have done against each opponent they have faced.
export default function PlayerProfile({ matchId, slug }) {
  const [player, setPlayer] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await api(`/api/matches/${matchId}/players/${slug}`);
      setPlayer(data.player);
      setError(null);
    } catch (err) {
      setError({ message: err.message, notFound: err.status === 404 });
    }
  }, [matchId, slug]);

  // Figures change with every ball, so refresh while the page is open.
  useEffect(() => {
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  if (error && !player) {
    return (
      <div className="page page-narrow">
        <div className="state state-error" role="alert">
          <p>{error.notFound ? 'There is no player with that name.' : `We could not load this player. ${error.message}`}</p>
          {error.notFound
            ? <Link to="/players" className="btn btn-primary">See all players</Link>
            : <button type="button" className="btn btn-primary" onClick={load}>Try again</button>}
        </div>
      </div>
    );
  }
  if (!player) {
    return (
      <div className="page" role="status">
        <div className="skeleton skeleton-hero" />
        <div className="skeleton" />
        <p className="visually-hidden">Loading player…</p>
      </div>
    );
  }

  const { batting, bowling, career } = player;
  const asBatter = player.headToHead.filter((row) => row.as === 'batter');
  const asBowler = player.headToHead.filter((row) => row.as === 'bowler');

  return (
    <div className="page">
      <Link to={`/teams/${player.teamSlug}`} className="back-link"><span aria-hidden="true">‹</span> {player.team}</Link>

      <header className="profile-head" style={{ '--team': player.color }}>
        <div className="profile-art">
          <PlayerArt name={player.name} color={player.color} number={player.number} role={player.role} />
        </div>
        <div>
          <p className="eyebrow">{player.role} · {player.team}</p>
          <h1>{player.name}</h1>
          <p className="muted">
            {[player.age && `Age ${player.age}`, player.bats, player.bowls || 'Keeps wicket', `Shirt number ${player.number}`].filter(Boolean).join(' · ')}
          </p>
        </div>
      </header>

      <div className="profile-grid">
        <section className="card">
          <h2 className="card-title">This match</h2>
          {!batting && !bowling && <p className="empty">Yet to bat or bowl in this match.</p>}
          {(batting || bowling) && (
            <dl className="stat-grid">
              {batting && <Stat label="Runs" value={`${batting.runs}${batting.out ? '' : '*'}`} />}
              {batting && <Stat label="Balls" value={batting.balls} />}
              {batting && <Stat label="Strike rate" value={batting.strikeRate.toFixed(1)} />}
              {batting && <Stat label="4s / 6s" value={`${batting.fours} / ${batting.sixes}`} />}
              {bowling && <Stat label="Overs" value={bowling.overs} />}
              {bowling && <Stat label="Wickets" value={`${bowling.wickets}/${bowling.runs}`} />}
              {bowling && <Stat label="Economy" value={bowling.economy.toFixed(2)} />}
            </dl>
          )}
        </section>

        <section className="card">
          <h2 className="card-title">Career</h2>
          <dl className="stat-grid">
            <Stat label="Matches" value={player.totals.matches} />
            <Stat label="Runs" value={player.totals.runs} />
            <Stat label="Wickets" value={player.totals.wickets} />
          </dl>
          <p className="hint">Earlier seasons plus this tournament.</p>
          <h3 className="card-subtitle">This tournament</h3>
          {!career ? (
            <p className="empty">Tournament figures appear once this player's first match has finished.</p>
          ) : (
            <>
              <p className="hint hint-top">Across {career.matches} finished {career.matches === 1 ? 'match' : 'matches'} in this tournament.</p>
              <dl className="stat-grid">
                <Stat label="Runs" value={career.runs} />
                <Stat label="Average" value={career.average === null ? '–' : career.average.toFixed(1)} />
                <Stat label="Strike rate" value={career.strikeRate.toFixed(1)} />
                <Stat label="Best" value={career.highScore} />
                <Stat label="Wickets" value={career.wickets} />
                <Stat label="Economy" value={career.economy.toFixed(2)} />
              </dl>
            </>
          )}
        </section>

        <section className="card span-2">
          <h2 className="card-title">Head to head</h2>
          {player.headToHead.length === 0 && <p className="empty">No head-to-head figures yet.</p>}
          {[['Batting against', asBatter, 'Bowler', 'Out'], ['Bowling to', asBowler, 'Batter', 'Wkts']].map(([title, rows, who, outLabel]) => (
            rows.length > 0 && (
              <div key={title} className="table-scroll">
                <table className="table">
                  <caption className="visually-hidden">{title}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{title}: {who.toLowerCase()}</th>
                      <th scope="col" className="num">Balls</th>
                      <th scope="col" className="num">Runs</th>
                      <th scope="col" className="num">{outLabel}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.opponent}>
                        <td><Link to={`/players/${row.opponentSlug}`} className="link">{row.opponent}</Link></td>
                        <td className="num">{row.balls}</td>
                        <td className="num strong">{row.runs}</td>
                        <td className="num">{row.dismissals}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ))}
          <p className="hint">From the ball-by-ball records of this match and the one before it.</p>
        </section>
      </div>
    </div>
  );
}
