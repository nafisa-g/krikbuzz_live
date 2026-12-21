import { ballChip, ballChipLabel, chipKind } from '../matchState.js';

const SHOWN = 60; // newest balls shown; older ones stay in memory only
const SOURCE_TAG = { ai: 'AI', admin: 'Desk' };

export default function BallFeed({ balls, summaries, status }) {
  const newestFirst = balls.slice(-SHOWN).reverse();
  const newestSeq = newestFirst[0]?.seq;
  const summary = summaries[summaries.length - 1];

  return (
    <>
      {summary && (
        <article className="summary">
          <h3>Innings {summary.innings} summary</h3>
          <p>{summary.text}</p>
          <ul>
            {summary.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
          </ul>
        </article>
      )}

      {balls.length === 0 ? (
        <p className="empty" role="status">
          {status === 'live' ? 'Waiting for the first ball of the match…' : 'Connecting to the live feed…'}
        </p>
      ) : (
        <ol className="feed" reversed>
          {newestFirst.map((ball) => (
            <li key={ball.seq} className={`feed-item feed-${chipKind(ball)}${ball.seq === newestSeq ? ' feed-new' : ''}`}>
              <div className="feed-side">
                <span className={`chip chip-${chipKind(ball)}`}>
                  <span aria-hidden="true">{ballChip(ball)}</span>
                  <span className="visually-hidden">{ballChipLabel(ball)}</span>
                </span>
                <span className="feed-over">{ball.over - 1}.{ball.ball}</span>
              </div>
              <div>
                <p className="feed-meta">
                  {ball.bowler} to {ball.batter} · {ball.score.runs}/{ball.score.wickets}
                  {SOURCE_TAG[ball.commentarySource] && (
                    <span className={`tag tag-${ball.commentarySource}`}>{SOURCE_TAG[ball.commentarySource]}</span>
                  )}
                </p>
                <p className="feed-text">{ball.commentary}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
