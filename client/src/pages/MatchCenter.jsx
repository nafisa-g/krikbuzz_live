import { useState } from 'react';
import Scoreboard from '../components/Scoreboard.jsx';
import BallFeed from '../components/BallFeed.jsx';
import ScorecardTab from '../components/ScorecardTab.jsx';
import HighlightsTab from '../components/HighlightsTab.jsx';
import Predict from '../components/Predict.jsx';
import Chat from '../components/Chat.jsx';
import Ask from '../components/Ask.jsx';
import Leaderboard from '../components/Leaderboard.jsx';
import Tabs from '../components/Tabs.jsx';
import FieldView from '../components/FieldView.jsx';

const FEED_TABS = [
  { id: 'feed', label: 'Ball by ball' },
  { id: 'highlights', label: 'Highlights' },
  { id: 'scorecard', label: 'Scorecard' },
];
const FAN_TABS = [
  { id: 'chat', label: 'Fan chat' },
  { id: 'board', label: 'Leaderboard' },
  { id: 'ask', label: 'Ask the match' },
];

// The most important page. Two columns on a laptop: commentary and scorecard
// on the left; predictions, chat, leaderboard and Ask on the right. On a
// phone the right column comes first, under the score.
export default function MatchCenter({ matchId, match, state, status, user, dispatch }) {
  const [feedTab, setFeedTab] = useState('feed');
  const [fanTab, setFanTab] = useState('chat');
  const lastBall = state.balls[state.balls.length - 1] || null;

  return (
    <>
      <Scoreboard match={match} balls={state.balls} status={status} flash={state.flash} />

      <div className="match-body">
        <div className="match-field">
          <FieldView match={match} balls={state.balls} />
        </div>

        <div className="match-feed">
          <Tabs tabs={FEED_TABS} active={feedTab} onChange={setFeedTab} label="Commentary and scorecard" />
          <section role="tabpanel" id={`panel-${feedTab}`} aria-labelledby={`tab-${feedTab}`}>
            {feedTab === 'feed' && <BallFeed balls={state.balls} summaries={state.summaries} status={status} />}
            {feedTab === 'highlights' && <HighlightsTab match={match} balls={state.balls} />}
            {feedTab === 'scorecard' && <ScorecardTab balls={state.balls} />}
          </section>
        </div>

        <div className="match-fans">
          <section className="card" aria-label="Predictions">
            <Predict
              matchId={matchId}
              user={user}
              match={match}
              lastBall={lastBall}
              overResult={state.overResult}
              stats={state.predictionStats}
              onStats={dispatch}
            />
          </section>

          <div>
            <Tabs tabs={FAN_TABS} active={fanTab} onChange={setFanTab} label="Chat, leaderboard and questions" />
            <section className="card" role="tabpanel" id={`panel-${fanTab}`} aria-labelledby={`tab-${fanTab}`}>
              {fanTab === 'chat' && <Chat matchId={matchId} user={user} messages={state.chat} />}
              {fanTab === 'board' && <Leaderboard rows={state.leaderboard} user={user} />}
              {fanTab === 'ask' && <Ask matchId={matchId} />}
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
