import PlayerArt from '../components/PlayerArt.jsx';
import { Link } from '../router.jsx';

// The order roles are listed in, with the heading used for each group.
const ROLES = [
  { role: 'Batter', title: 'Batters' },
  { role: 'Wicketkeeper', title: 'Wicketkeeper' },
  { role: 'All-rounder', title: 'All-rounders' },
  { role: 'Bowler', title: 'Bowlers' },
];

// [{ slug, name, short, color, players }] from the flat list of players.
function groupByTeam(players) {
  const teams = new Map();
  for (const player of players) {
    if (!teams.has(player.teamSlug)) {
      teams.set(player.teamSlug, { slug: player.teamSlug, name: player.team, short: player.teamShort, color: player.color, players: [] });
    }
    teams.get(player.teamSlug).players.push(player);
  }
  return [...teams.values()];
}

const countRole = (team, role) => team.players.filter((player) => player.role === role).length;

function LoadStates({ players, error, onRetry }) {
  if (error && !players) {
    return (
      <div className="state state-error" role="alert">
        <p>We could not load the teams. {error}</p>
        <button type="button" className="btn btn-primary" onClick={onRetry}>Try again</button>
      </div>
    );
  }
  if (!players) {
    return (
      <div className="team-grid" role="status">
        <div className="skeleton skeleton-hero" />
        <div className="skeleton skeleton-hero" />
        <p className="visually-hidden">Loading teams…</p>
      </div>
    );
  }
  return null;
}

// "/teams": one large tile per team. Choosing a tile opens that squad.
export function Teams({ players, error, onRetry }) {
  const teams = players ? groupByTeam(players) : [];
  return (
    <div className="page">
      <div className="page-head">
        <h1>Teams</h1>
        <p className="muted">Pick a team to see its squad.</p>
      </div>
      <LoadStates players={players} error={error} onRetry={onRetry} />
      {players && (
        <>
          <ul className="team-grid">
            {teams.map((team) => (
              <li key={team.slug} className="team-tile" style={{ '--team': team.color }}>
                <span className="team-tile-code" aria-hidden="true">{team.short}</span>
                <h2 className="team-tile-name">
                  <Link to={`/teams/${team.slug}`} className="card-link">{team.name}</Link>
                </h2>
                <p className="team-tile-count">{team.players.length} players</p>
                <p className="team-tile-roles">
                  {ROLES.map(({ role, title }) => `${countRole(team, role)} ${countRole(team, role) === 1 ? role.toLowerCase() : title.toLowerCase()}`).join(' · ')}
                </p>
                <div className="team-tile-faces" aria-hidden="true">
                  {team.players.slice(0, 6).map((player) => (
                    <span key={player.name} className="face">
                      <PlayerArt name={player.name} color={player.color} role={player.role} />
                    </span>
                  ))}
                  <span className="face face-more">+{team.players.length - 6}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="hint"><Link to="/players" className="link">See every player's figures in the live match</Link></p>
        </>
      )}
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

// "/teams/royals": every player in one team, grouped by role.
export function TeamSquad({ slug, players, error, onRetry }) {
  const team = players ? groupByTeam(players).find((t) => t.slug === slug) : null;

  if (!players) {
    return <div className="page"><LoadStates players={players} error={error} onRetry={onRetry} /></div>;
  }
  if (!team) {
    return (
      <div className="page page-narrow">
        <div className="state">
          <h1>Team not found</h1>
          <p className="muted">There is no team with that name.</p>
          <Link to="/teams" className="btn btn-primary">See the teams</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ '--team': team.color }}>
      <Link to="/teams" className="back-link"><span aria-hidden="true">‹</span> Teams</Link>

      <header className="squad-head">
        <span className="team-tile-code" aria-hidden="true">{team.short}</span>
        <p className="eyebrow">Squad</p>
        <h1>{team.name}</h1>
        <ul className="squad-counts">
          <li><strong>{team.players.length}</strong> players</li>
          {ROLES.map(({ role, title }) => (
            <li key={role}><strong>{countRole(team, role)}</strong> {countRole(team, role) === 1 ? role.toLowerCase() : title.toLowerCase()}</li>
          ))}
        </ul>
      </header>

      {ROLES.map(({ role, title }) => {
        const group = team.players.filter((player) => player.role === role);
        if (group.length === 0) return null;
        return (
          <section key={role} className="squad-group" aria-labelledby={`role-${role}`}>
            <h2 id={`role-${role}`} className="squad-title">{title} <span className="muted">{group.length}</span></h2>
            <ul className="squad-grid">
              {group.map((player) => (
                <li key={player.name} className="squad-card">
                  <div className="squad-photo">
                    <PlayerArt name={player.name} color={player.color} number={player.number} role={player.role} />
                    <span className="squad-number" aria-hidden="true">{player.number}</span>
                  </div>
                  <div className="squad-body">
                    <p className="player-role">{player.role}</p>
                    <h3 className="player-name">
                      <Link to={`/players/${player.slug}`} className="card-link">{player.name}</Link>
                    </h3>
                    <dl className="squad-details">
                      <Detail label="Age" value={player.age ?? '–'} />
                      <Detail label="Bats" value={player.bats ?? '–'} />
                      <Detail label="Bowls" value={player.bowls ?? 'Keeps wicket'} />
                    </dl>
                    <dl className="player-stats squad-stats">
                      <Detail label="Matches" value={player.totals.matches} />
                      <Detail label="Runs" value={player.totals.runs} />
                      <Detail label="Wickets" value={player.totals.wickets} />
                    </dl>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="hint">Matches, runs and wickets are career figures: earlier seasons plus every finished match in this tournament.</p>
    </div>
  );
}
