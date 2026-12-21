export default function Leaderboard({ rows, user }) {
  return (
    <>
      <h2 className="visually-hidden">Leaderboard</h2>
      {rows.length === 0 ? (
        <p className="empty">No points yet. Predict an over to get on the board.</p>
      ) : (
        <table className="table">
          <caption className="visually-hidden">Fans ranked by prediction points</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Fan</th>
              <th scope="col" className="num">Right</th>
              <th scope="col" className="num">Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.userId} className={user && row.userId === user.id ? 'me' : undefined}>
                <td>{row.rank}</td>
                <td>{row.name}{user && row.userId === user.id ? ' (you)' : ''}</td>
                <td className="num">{row.correct}/{row.played}</td>
                <td className="num strong">{row.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hint">10 points for the right bucket, 3 for the bucket next to it. Updates after every over.</p>
    </>
  );
}
