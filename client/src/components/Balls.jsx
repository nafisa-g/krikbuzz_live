import { ballChip, ballChipLabel, chipKind } from '../matchState.js';

// A row of small coloured circles, one per ball: 0, 1, 4, 6, W ...
export default function Balls({ balls, label, size = 'md' }) {
  if (balls.length === 0) return null;
  return (
    <ul className={`chips chips-${size}`} aria-label={label}>
      {balls.map((ball) => (
        <li key={ball.seq} className={`chip chip-${chipKind(ball)}`}>
          <span aria-hidden="true">{ballChip(ball)}</span>
          <span className="visually-hidden">{ballChipLabel(ball)}</span>
        </li>
      ))}
    </ul>
  );
}
