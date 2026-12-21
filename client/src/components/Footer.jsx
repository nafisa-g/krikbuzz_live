import { Link } from '../router.jsx';
import { BrandMark } from './Nav.jsx';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <p className="brand"><BrandMark /><span>Krikbuzz <span className="brand-live">Live</span></span></p>
          <p className="footer-note">
            A live cricket match centre. The demo match, its teams and its players are simulated and loop forever.
          </p>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <Link to="/">Home</Link>
          <Link to="/matches">Matches</Link>
          <Link to="/match/demo">Live match</Link>
          <Link to="/players">Players</Link>
          <Link to="/leaderboard">Leaderboard</Link>
        </nav>
      </div>
    </footer>
  );
}
