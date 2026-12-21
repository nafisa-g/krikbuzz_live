import { useState } from 'react';
import { ballChip, ballChipLabel, chipKind, keyMoments, oversByInnings, wormLines } from '../matchState.js';
import Balls from './Balls.jsx';
import { teamOf } from './MatchCards.jsx';

const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'wickets', label: 'Wickets', test: (ball) => ball.wicket },
  { id: 'sixes', label: 'Sixes', test: (ball) => ball.runs === 6 && !ball.wicket },
  { id: 'fours', label: 'Fours', test: (ball) => ball.runs === 4 && !ball.wicket },
];
const BIG_OVER = 11; // the "11+" prediction bucket
const QUIET_OVER = 5; // the "0-5" prediction bucket

// The "worm": each team's running total, over by over, on one chart, so you
// can see who was ahead at any point. Drawn as plain SVG, 400 x 190 units.
function Worm({ match, balls }) {
  const lines = wormLines(balls);
  const left = 30, right = 372, top = 12, bottom = 160;
  const maxOvers = 20;
  const target = balls[balls.length - 1].score.target || 0;
  const highest = Math.max(60, target, ...lines.flatMap((line) => line.points.map((point) => point.runs)));
  const top50 = Math.ceil(highest / 50) * 50; // round the scale up to a multiple of 50
  const x = (over) => left + (over / maxOvers) * (right - left);
  const y = (runs) => bottom - (runs / top50) * (bottom - top);
  const summary = lines.map((line) => {
    const end = line.points[line.points.length - 1];
    return `${line.battingTeam} ${end.runs} after ${end.over.toFixed(1)} overs`;
  }).join('; ');

  return (
    <svg className="worm" viewBox="0 0 400 190" role="img" aria-label={`Running totals. ${summary}.`}>
      {[0, 0.5, 1].map((share) => (
        <g key={share}>
          <line x1={left} x2={right} y1={y(top50 * share)} y2={y(top50 * share)} stroke="#fff" strokeOpacity="0.1" />
          <text x={left - 6} y={y(top50 * share) + 4} textAnchor="end">{top50 * share}</text>
        </g>
      ))}
      {[0, 5, 10, 15, 20].map((over) => <text key={over} x={x(over)} y={bottom + 16} textAnchor="middle">{over}</text>)}
      <text x={(left + right) / 2} y="188" textAnchor="middle">overs</text>
      {target > 0 && (
        <line x1={left} x2={right} y1={y(target)} y2={y(target)} stroke="#fff" strokeOpacity="0.45" strokeDasharray="4 4" />
      )}
      {lines.map((line) => {
        const team = teamOf(match, line.battingTeam);
        const end = line.points[line.points.length - 1];
        return (
          <g key={line.innings}>
            <polyline
              points={line.points.map((point) => `${x(point.over)},${y(point.runs)}`).join(' ')}
              fill="none" stroke={team.color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round"
            />
            <circle cx={x(end.over)} cy={y(end.runs)} r="3.5" fill={team.color} stroke="#0b0f17" />
            {/* Near the right edge the label sits to the left of the dot so it is not cut off. */}
            <text
              className="worm-end"
              x={x(end.over) > right - 60 ? x(end.over) - 6 : x(end.over) + 6}
              y={y(end.runs) - 7}
              textAnchor={x(end.over) > right - 60 ? 'end' : 'start'}
              style={{ fill: team.color }}
            >
              {team.short} {end.runs}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// The match at a glance: the worm, a bar for every over (tap one to see its
// balls), then the wickets, sixes and fours to read again. Everything is
// worked out from the balls the browser already holds.
export default function HighlightsTab({ match, balls }) {
  const [filter, setFilter] = useState('all');
  const [picked, setPicked] = useState(null); // "innings-over" of the bar that was tapped
  const innings = oversByInnings(balls);
  const active = FILTERS.find((f) => f.id === filter);
  const moments = keyMoments(balls).filter(active.test);

  if (balls.length === 0) return <p className="empty">Highlights appear once the first ball is bowled.</p>;

  // One scale for both innings, so the bars can be compared.
  const tallest = Math.max(12, ...innings.flatMap((entry) => entry.overs.map((over) => over.runs)));

  return (
    <>
      <section className="card" style={{ marginBottom: 16 }}>
        <h3 className="card-title">Running totals</h3>
        <Worm match={match} balls={balls} />
        <p className="hint">The line that is higher at any over was ahead at that stage. The dashed line is the target.</p>
      </section>

      {[...innings].reverse().map((entry) => {
        const pickedOver = entry.overs.find((over) => picked === `${entry.innings}-${over.over}`);
        return (
          <section key={entry.innings} className="card" style={{ marginBottom: 16 }}>
            <h3 className="card-title">{entry.battingTeam}: runs per over</h3>
            <ol className="over-chart" aria-label={`${entry.battingTeam}, runs in each over. Choose an over to see its balls.`}>
              {entry.overs.map((over) => {
                const size = over.runs >= BIG_OVER ? ' over-bar-big' : over.runs <= QUIET_OVER ? ' over-bar-quiet' : '';
                const key = `${entry.innings}-${over.over}`;
                return (
                  <li key={over.over} className={`over-bar${size}`}>
                    <button
                      type="button"
                      className="over-bar-button"
                      aria-pressed={picked === key}
                      aria-label={`Over ${over.over}: ${over.runs} runs${over.wickets > 0 ? `, ${over.wickets} ${over.wickets === 1 ? 'wicket' : 'wickets'}` : ''}`}
                      onClick={() => setPicked(picked === key ? null : key)}
                    >
                      {over.wickets > 0 && (
                        <span className="over-bar-wickets" aria-hidden="true">
                          {Array.from({ length: over.wickets }, (_, i) => <span key={i} />)}
                        </span>
                      )}
                      <span className="over-bar-runs" aria-hidden="true">{over.runs}</span>
                      <span className="over-bar-fill" style={{ height: `${(over.runs / tallest) * 78}%` }} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="over-axis" aria-hidden="true">
              <span>Over 1</span>
              <span>Over {entry.overs[entry.overs.length - 1].over}</span>
            </p>

            {pickedOver ? (
              <div className="over-detail" role="status">
                <strong>Over {pickedOver.over}: {pickedOver.runs} runs</strong>
                <Balls
                  balls={balls.filter((ball) => ball.innings === entry.innings && ball.over === pickedOver.over)}
                  label={`Balls in over ${pickedOver.over}`}
                />
                <span className="muted">
                  {balls.find((ball) => ball.innings === entry.innings && ball.over === pickedOver.over).bowler} bowling
                </span>
              </div>
            ) : (
              <p className="chart-key" aria-hidden="true">
                <span><i style={{ background: 'var(--six)' }} /> 11 or more</span>
                <span><i style={{ background: 'var(--primary)' }} /> 6 to 10</span>
                <span><i style={{ background: 'color-mix(in oklab, var(--muted) 45%, var(--card))' }} /> 5 or fewer</span>
                <span><i style={{ background: 'var(--wicket)', borderRadius: '50%' }} /> wicket</span>
                <span>Tap a bar to see that over</span>
              </p>
            )}
          </section>
        );
      })}

      <div className="moment-filters" role="group" aria-label="Filter key moments">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="filter" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {moments.length === 0 ? (
        <p className="empty">Nothing here yet in this match.</p>
      ) : (
        <ol className="feed" reversed>
          {moments.map((ball) => (
            <li key={ball.seq} className={`feed-item feed-${chipKind(ball)}`}>
              <div className="feed-side">
                <span className={`chip chip-${chipKind(ball)}`}>
                  <span aria-hidden="true">{ballChip(ball)}</span>
                  <span className="visually-hidden">{ballChipLabel(ball)}</span>
                </span>
                <span className="feed-over">{ball.over - 1}.{ball.ball}</span>
              </div>
              <div>
                <p className="feed-meta">Innings {ball.innings} · {ball.bowler} to {ball.batter} · {ball.score.runs}/{ball.score.wickets}</p>
                <p className="feed-text">{ball.commentary}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
