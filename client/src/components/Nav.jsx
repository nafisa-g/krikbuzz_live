import { Link } from '../router.jsx';

const LINKS = [
  { to: '/', label: 'Home', icon: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { to: '/matches', label: 'Matches', icon: 'M4 5h16v3H4zm0 5.5h16v3H4zM4 16h16v3H4z' },
  { to: '/match/demo', label: 'Live', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-2 5l6 4-6 4z' },
  { to: '/teams', label: 'Teams', also: '/players', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 8c0-4 4-6 8-6s8 2 8 6z' },
  { to: '/leaderboard', label: 'Fans', icon: 'M5 21V10h4v11zm5 0V3h4v18zm5 0v-8h4v8z' },
];

// `also` is a second section that lights up the same link (player pages
// belong under Teams).
function isActive(path, to, also) {
  if (to === '/') return path === '/';
  if (also && isActive(path, also)) return true;
  return path === to || path.startsWith(`${to}/`);
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="14" />
      <path d="M9.5 4.5c4.5 6.5 4.5 16.5 0 23M22.5 4.5c-4.5 6.5-4.5 16.5 0 23" />
    </svg>
  );
}

// The top bar (all screens) and the bottom tab bar (phones only).
// `live` is { short, runs, wickets, overs } for the orange score chip.
export default function Nav({ path, user, live, onLogout }) {
  const topLinks = LINKS.filter((link) => link.to !== '/match/demo');
  if (user?.role === 'admin') topLinks.push({ to: '/admin', label: 'Admin' });

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="Krikbuzz Live, home">
            <BrandMark />
            <span>Krikbuzz <span className="brand-live">Live</span></span>
          </Link>
          <nav className="topnav" aria-label="Main">
            {topLinks.map((link) => (
              <Link key={link.to} to={link.to} className="topnav-link" aria-current={isActive(path, link.to, link.also) ? 'page' : undefined}>
                {link.label}
              </Link>
            ))}
          </nav>
          <Link to="/match/demo" className="live-chip" aria-label={live ? `Live: ${live.short} ${live.runs} for ${live.wickets}, ${live.overs} overs. Open match centre` : 'Open the live match centre'}>
            <span className="live-chip-dot" aria-hidden="true" />
            {live ? `${live.short} ${live.runs}/${live.wickets} (${live.overs})` : 'Live'}
          </Link>
          {user ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout} title={`Signed in as ${user.name}`}>Log out</button>
          ) : (
            <Link to="/login" className="btn btn-ghost btn-sm">Log in</Link>
          )}
        </div>
      </header>

      <nav className="bottomnav" aria-label="Main, mobile">
        {LINKS.map((link) => (
          <Link key={link.to} to={link.to} className="bottomnav-link" aria-current={isActive(path, link.to, link.also) ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={link.icon} /></svg>
            {link.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
