import { scorecards } from '../matchState.js';

// Full batting and bowling tables, worked out from the balls in the browser.
export default function ScorecardTab({ balls }) {
  const cards = scorecards(balls);
  if (cards.length === 0) return <p className="empty">The scorecard fills in once the first ball is bowled.</p>;

  return (
    <div className="scorecards">
      {[...cards].reverse().map((card) => (
        <section key={card.innings} className="card">
          <h3 className="card-title">
            {card.battingTeam} <span className="num">{card.score.runs}/{card.score.wickets}</span>
            <span className="muted small"> ({card.score.overs} ov)</span>
          </h3>

          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">{card.battingTeam} batting</caption>
              <thead>
                <tr><th scope="col">Batter</th><th scope="col" className="num">R</th><th scope="col" className="num">B</th><th scope="col" className="num">4s</th><th scope="col" className="num">6s</th></tr>
              </thead>
              <tbody>
                {card.batters.map((batter) => (
                  <tr key={batter.name}>
                    <td>{batter.name}<span className="how">{batter.how}</span></td>
                    <td className="num strong">{batter.runs}</td>
                    <td className="num">{batter.balls}</td>
                    <td className="num">{batter.fours}</td>
                    <td className="num">{batter.sixes}</td>
                  </tr>
                ))}
                <tr><td className="muted">Extras</td><td className="num">{card.extras}</td><td /><td /><td /></tr>
              </tbody>
            </table>
          </div>

          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">{card.bowlingTeam} bowling</caption>
              <thead>
                <tr><th scope="col">Bowler</th><th scope="col" className="num">O</th><th scope="col" className="num">R</th><th scope="col" className="num">W</th></tr>
              </thead>
              <tbody>
                {card.bowlers.map((bowler) => (
                  <tr key={bowler.name}>
                    <td>{bowler.name}</td>
                    <td className="num">{bowler.overs}</td>
                    <td className="num">{bowler.runs}</td>
                    <td className="num strong">{bowler.wickets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
