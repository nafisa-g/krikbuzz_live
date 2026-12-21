import { ballChipLabel, chipKind } from '../matchState.js';
import { teamOf } from './MatchCards.jsx';

// The ground seen from above, 400 x 300 units.
const CENTRE = { x: 200, y: 150 };
const RADIUS = { x: 186, y: 136 }; // the boundary rope
const BOWLER = { x: 200, y: 120 }; // top end of the pitch
const STRIKER = { x: 200, y: 180 }; // bottom end of the pitch

// How far a shot travels, as a share of the way to the rope.
const REACH = { 1: 0.4, 2: 0.6, 3: 0.8, 4: 1, 6: 1.1 };

// Fielders are decoration: nine fixed positions around the ground.
const FIELDERS = [[200, 196], [120, 150], [285, 140], [150, 70], [262, 66], [92, 215], [305, 222], [200, 262], [60, 120]];

// Where a shot ends: `angle` degrees round the ground, `runs` decides the distance.
function shotEnd(ball) {
  const radians = (ball.angle * Math.PI) / 180;
  const reach = REACH[ball.runs] || 0.5;
  return {
    x: CENTRE.x + Math.cos(radians) * RADIUS.x * reach,
    y: CENTRE.y + Math.sin(radians) * RADIUS.y * reach,
  };
}

const CALLOUT = { four: 'Four!', six: 'Six!', wicket: 'Wicket!' };

// A live picture of the match: every scoring shot of the innings is drawn as
// a line from the batter, and the latest ball is animated: bowler to batter,
// then out to where it was hit. The direction of each shot comes from the
// server with the ball, so every fan sees the same picture.
export default function FieldView({ match, balls }) {
  const last = balls[balls.length - 1] || null;
  const innings = last ? balls.filter((ball) => ball.innings === last.innings) : [];
  const shots = innings.filter((ball) => ball.angle !== null && ball.angle !== undefined && ball.runs > 0);
  const fours = innings.filter((ball) => ball.runs === 4).length;
  const sixes = innings.filter((ball) => ball.runs === 6).length;
  const team = last ? teamOf(match, last.battingTeam) : null;

  const lastIsShot = last && shots[shots.length - 1] === last;
  const end = lastIsShot ? shotEnd(last) : STRIKER; // a ball that is not hit stops at the batter
  const kind = last ? chipKind(last) : 'plain';
  const callout = last ? (CALLOUT[kind] || null) : null;
  const summary = last
    ? `Field view. Last ball: ${ballChipLabel(last)}, ${last.bowler} to ${last.batter}. ${fours} fours and ${sixes} sixes this innings.`
    : 'Field view. Waiting for the first ball.';

  return (
    <section className="field-card" aria-label="Field view">
      <div className="field-head">
        <h2>Live field</h2>
        {last && <p className="muted small">{last.bowler} to {last.batter}</p>}
      </div>

      <div style={{ position: 'relative' }}>
        <svg className="field-svg" viewBox="0 0 400 300" role="img" aria-label={summary}>
          <defs>
            <radialGradient id="grass" cx="50%" cy="50%" r="60%">
              <stop offset="0" stopColor="#1f6b3f" />
              <stop offset="1" stopColor="#0f3a24" />
            </radialGradient>
            <clipPath id="ground"><ellipse cx={CENTRE.x} cy={CENTRE.y} rx={RADIUS.x} ry={RADIUS.y} /></clipPath>
          </defs>
          <rect width="400" height="300" fill="#0a1220" />
          <ellipse cx={CENTRE.x} cy={CENTRE.y} rx={RADIUS.x + 9} ry={RADIUS.y + 9} fill="#0d2a1b" />
          <ellipse cx={CENTRE.x} cy={CENTRE.y} rx={RADIUS.x} ry={RADIUS.y} fill="url(#grass)" />
          {/* mowing stripes */}
          <g clipPath="url(#ground)" opacity="0.07">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={20 + i * 56} y="0" width="28" height="300" fill="#fff" />)}
          </g>
          <ellipse cx={CENTRE.x} cy={CENTRE.y} rx={RADIUS.x} ry={RADIUS.y} fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="1.6" />
          <ellipse cx={CENTRE.x} cy={CENTRE.y} rx="92" ry="68" fill="none" stroke="#fff" strokeOpacity="0.22" strokeDasharray="4 5" />
          {/* pitch and stumps */}
          <rect x="191" y="114" width="18" height="72" rx="2" fill="#c9a66b" />
          <rect x="195" y="116" width="10" height="2.5" fill="#f4e3b5" />
          <rect key={last && last.wicket ? last.seq : 'stumps'} className={last && last.wicket ? 'field-stumps-hit' : undefined} x="195" y="181.5" width="10" height="2.5" fill="#f4e3b5" />

          {FIELDERS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.4" fill="#fff" opacity="0.55" />)}
          <circle cx={BOWLER.x} cy={BOWLER.y - 8} r="4" fill="#fff" opacity="0.8" />
          <circle cx={STRIKER.x - 7} cy={STRIKER.y} r="4.4" fill={team ? team.color : '#f97316'} stroke="#fff" strokeWidth="1" />
          <circle cx={BOWLER.x + 7} cy={BOWLER.y + 2} r="4.4" fill={team ? team.color : '#f97316'} stroke="#fff" strokeWidth="1" opacity="0.8" />

          {/* every scoring shot of the innings */}
          {shots.map((ball) => {
            const to = shotEnd(ball);
            const tone = ball.runs === 6 ? 'six' : ball.runs === 4 ? 'four' : 'run';
            const latest = ball === last;
            return (
              <line
                key={ball.seq}
                className={`field-shot field-shot-${tone}${latest ? ' field-shot-latest' : ''}`}
                x1={STRIKER.x} y1={STRIKER.y} x2={to.x} y2={to.y}
                strokeWidth={latest ? 2.6 : tone === 'run' ? 1 : 1.6}
              />
            );
          })}

          {/* the latest ball; a new key restarts the animation */}
          {last && (
            <circle
              key={last.seq}
              className={`field-ball${kind === 'six' ? ' field-ball-six' : ''}`}
              r="4"
              fill="#fff"
              stroke="#0a1220"
              strokeWidth="0.8"
              style={{
                '--bx': `${BOWLER.x}px`, '--by': `${BOWLER.y}px`,
                '--sx': `${STRIKER.x}px`, '--sy': `${STRIKER.y}px`,
                '--tx': `${end.x}px`, '--ty': `${end.y}px`,
              }}
            />
          )}
        </svg>

        {callout && <p key={last.seq} className={`field-callout field-callout-${kind}`} aria-hidden="true">{callout}</p>}
      </div>

      <p className="field-foot">
        <span>{team ? `${team.name}: shots this innings` : 'Waiting for the first ball'}</span>
        <span><strong>{fours}</strong> fours · <strong>{sixes}</strong> sixes</span>
      </p>
    </section>
  );
}
