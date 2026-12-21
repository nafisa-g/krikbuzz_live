import { Link } from '../router.jsx';
import { initials } from '../components/PlayerArt.jsx';
import Leaderboard from '../components/Leaderboard.jsx';

const MEDALS = ['1st', '2nd', '3rd'];

export default function LeaderboardPage({ rows, user }) {
  const podium = rows.slice(0, 3);

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <h1>Fan leaderboard</h1>
        <p className="muted">Predict the runs in each over. 10 points for the right bucket, 3 for the one next to it.</p>
      </div>

      {podium.length > 0 && (
        <ol className="podium" aria-label="Top three fans">
          {podium.map((row, index) => (
            <li key={row.userId} className={`podium-step podium-${index + 1}`}>
              <span className="podium-avatar" aria-hidden="true">{initials(row.name)}</span>
              <span className="podium-place">{MEDALS[index]}</span>
              <span className="podium-name">{row.name}</span>
              <span className="podium-points">{row.points} pts</span>
            </li>
          ))}
        </ol>
      )}

      <section className="panel">
        <Leaderboard rows={rows} user={user} />
      </section>

      {!user && (
        <p className="hint center">
          <Link to="/login" className="link">Log in</Link> and predict an over to get on the board.
        </p>
      )}
    </div>
  );
}
