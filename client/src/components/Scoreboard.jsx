import { liveStats, matchInsights, requiredRate, teamScores } from '../matchState.js';
import { useMosaic } from '../images.js';
import Balls from './Balls.jsx';
import Photo from './Photo.jsx';
import { LivePill, liveView, teamOf } from './MatchCards.jsx';

const STATUS_NOTE = { connecting: 'Connecting…', reconnecting: 'Reconnecting…' };

function TeamRow({ team, row }) {
  return (
    <div className={`team-row${row.batting ? '' : ' team-row-quiet'}`}>
      <span className="team-disc" style={{ background: team.color }}>{team.short}</span>
      <div className="team-row-name">
        <p>{team.name}</p>
        <p className="muted small">{row.score ? `${row.score.overs} overs` : 'Yet to bat'}</p>
      </div>
      <p className="team-row-score">{row.score ? `${row.score.runs}/${row.score.wickets}` : '–'}</p>
    </div>
  );
}

// The header of the Match Centre: title, both teams' scores, the chase, the
// batters at the crease and the current over. Before the first ball arrives
// over the WebSocket it shows the score loaded over HTTP.
export default function Scoreboard({ match, balls, status, flash }) {
  const lastBall = balls[balls.length - 1] || null;
  const view = liveView(match, balls);
  const { score } = view;
  const stats = liveStats(balls);
  const chase = requiredRate(score);
  const insights = matchInsights(balls);
  const battingInfo = teamOf(match, view.battingTeam);
  const bowlingInfo = teamOf(match, view.bowlingTeam);
  const rows = teamScores(balls, match);
  const thisOver = lastBall ? balls.filter((ball) => ball.innings === lastBall.innings && ball.over === lastBall.over) : [];
  const [home, away] = match.teamInfo || [];
  const where = match.tournament ? `${match.tournament.name} · ${match.tournament.venue}` : '';
  const photos = useMosaic();

  return (
    <section className="match-head" aria-label="Scorecard">
      <Photo src={photos.large(photos.first(['stadium-night', 'crowd', 'big-six']))} className="match-head-photo" lazy={false} />
      <div className="match-head-shade" aria-hidden="true" />

      <div className="match-head-inner">
        <p className="match-head-meta">
          <LivePill />
          <span className="muted">{where}</span>
          {STATUS_NOTE[status] && <span className="status-note" role="status">{STATUS_NOTE[status]}</span>}
        </p>
        <h1 className="match-title">{home ? home.name : view.battingTeam} <span className="vs">v</span> {away ? away.name : view.bowlingTeam}</h1>

        <div className="match-head-grid">
          <div className="glass score-box">
            {/* Re-mounting this element (new key) replays the flash animation. */}
            {flash && <div key={flash.seq} className={`flash flash-${flash.kind}`} aria-hidden="true" />}
            {rows.map((row) => <TeamRow key={row.team} team={teamOf(match, row.team)} row={row} />)}

            {view.result && <p className="accent-line">{view.result}. A new match starts in a moment.</p>}
            {!view.result && chase && <p className="accent-line">{view.battingTeam} need {chase.runsLeft} runs from {chase.ballsLeft} balls</p>}
            {!view.result && !chase && (
              <p className="accent-line">
                {view.battingTeam} batting first{insights ? ` · projected ${insights.projected}` : ''}
              </p>
            )}

            <dl className="stat-tiles">
              <div><dt>Run rate</dt><dd>{score.runRate.toFixed(2)}</dd></div>
              {score.target ? (
                <>
                  <div><dt>Required</dt><dd>{chase && !view.result ? chase.rate.toFixed(2) : '–'}</dd></div>
                  <div><dt>Target</dt><dd>{score.target}</dd></div>
                </>
              ) : (
                <>
                  <div><dt>Extras</dt><dd>{insights ? insights.extras : 0}</dd></div>
                  <div><dt>Partnership</dt><dd>{insights ? insights.partnership : 0}</dd></div>
                </>
              )}
            </dl>
          </div>

          <div className="match-head-side">
            <div className="glass">
              <h2 className="label">At the crease</h2>
              {!stats && <p className="muted">Waiting for the first ball…</p>}
              {stats && (
                <>
                  {stats.atCrease.map((batter) => (
                    <p key={batter.name} className="crease-row">
                      <span>{batter.name}{batter.name === stats.lastFaced && <span className="striker" title="Faced the last ball"> *</span>}</span>
                      <span className="num"><strong>{batter.runs}</strong> ({batter.balls})</span>
                    </p>
                  ))}
                  {stats.bowler && (
                    <p className="crease-row crease-bowler">
                      <span className="muted">Bowling: {stats.bowler.name}</span>
                      <span className="num"><strong>{stats.bowler.wickets}/{stats.bowler.runs}</strong> ({stats.bowler.overs})</span>
                    </p>
                  )}
                  <div className="this-over">
                    <span className="label">This over</span>
                    <Balls balls={thisOver} label={`Balls in over ${lastBall.over}`} />
                  </div>
                </>
              )}
            </div>

            {insights && insights.winChance !== null && (
              <div className="glass">
                <p className="win-row">
                  <span>{battingInfo.short} {insights.winChance}%</span>
                  <span className="label">{insights.winChanceSource === 'simulation' ? 'Win chance · 200 simulated finishes' : 'Win chance · estimate'}</span>
                  <span>{100 - insights.winChance}% {bowlingInfo.short}</span>
                </p>
                <div
                  className="win-bar"
                  role="img"
                  aria-label={`${view.battingTeam} ${insights.winChance}% to win, ${view.bowlingTeam} ${100 - insights.winChance}%`}
                  style={{ background: bowlingInfo.color }}
                >
                  <div style={{ width: `${insights.winChance}%`, background: battingInfo.color }} />
                </div>
              </div>
            )}

            {stats && stats.lastWicket && (
              <div className="glass last-wicket">
                <span className="label">Last wicket</span>
                <span>{stats.lastWicket.dismissed}, {stats.lastWicket.wicketKind} · {stats.lastWicket.over - 1}.{stats.lastWicket.ball} ov</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* The score changes every few seconds, so it is not a live region.
          Only wickets and the result are announced to screen readers. */}
      <p className="visually-hidden" aria-live="assertive">
        {lastBall?.wicket ? `Wicket. ${lastBall.dismissed} is out. ${lastBall.battingTeam} ${score.runs} for ${score.wickets}.` : ''}
        {lastBall?.matchEnd ? ` ${lastBall.result}.` : ''}
      </p>
    </section>
  );
}
