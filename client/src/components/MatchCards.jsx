import { Link } from '../router.jsx';
import { liveStats, requiredRate } from '../matchState.js';
import { useMosaic } from '../images.js';
import Balls from './Balls.jsx';
import Photo from './Photo.jsx';

// Finds a team's colour and short name from the match loaded over HTTP.
export function teamOf(match, name) {
  return (match.teamInfo || []).find((team) => team.name === name) || { name, short: name.slice(0, 3).toUpperCase(), color: '#F97316' };
}

// What to show for the match right now: from the latest ball if we have one,
// otherwise from the snapshot loaded over HTTP.
export function liveView(match, balls) {
  const last = balls[balls.length - 1];
  return last
    ? { innings: last.innings, battingTeam: last.battingTeam, bowlingTeam: last.bowlingTeam, score: last.score, result: last.result }
    : match;
}

export function LivePill() {
  return (
    <span className="live-pill">
      <span className="live-pill-dot" aria-hidden="true" />
      Live
    </span>
  );
}

function titleOf(match) {
  const [home, away] = match.teamInfo || [];
  return home && away ? [home.name, away.name] : [match.battingTeam, match.bowlingTeam];
}

// The wide photo card for the match being played, used on Home and Matches.
export function LiveCard({ match, balls }) {
  const view = liveView(match, balls);
  const batting = teamOf(match, view.battingTeam);
  const chase = requiredRate(view.score);
  const stats = liveStats(balls);
  const [home, away] = titleOf(match);
  const where = match.tournament ? `${match.tournament.name} · ${match.tournament.venue}` : '';
  const photos = useMosaic();

  return (
    <Link to={`/match/${match.id}`} className="live-card">
      <Photo src={photos.large(photos.first(['cover-drive', 'big-six', 'stadium-night']))} className="live-card-photo" />
      <span className="live-card-shade" aria-hidden="true" />
      <span className="live-card-body">
        <span className="live-card-meta"><LivePill /> <span className="muted">{where}</span></span>
        <span className="live-card-title">{home} <span className="vs">v</span> {away}</span>
        <span className="live-card-score">
          {batting.short} {view.score.runs}/{view.score.wickets}
          <span className="live-card-overs">{view.score.overs} ov</span>
        </span>
        {view.result
          ? <span className="accent-line">{view.result}</span>
          : chase && <span className="accent-line">{view.battingTeam} need {chase.runsLeft} runs from {chase.ballsLeft} balls</span>}
        <span className="live-card-foot">
          {stats ? <Balls balls={stats.lastSix} label="Latest balls" /> : <span />}
          <span className="live-card-open">Open match centre <span aria-hidden="true">›</span></span>
        </span>
      </span>
    </Link>
  );
}

function formatStart(iso) {
  return new Date(iso).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' });
}

// `photo` is the photo name chosen by the page.
export function UpcomingCard({ fixture, photo }) {
  const photos = useMosaic();
  return (
    <li className="fixture-card">
      <div className="fixture-photo"><Photo src={photos.small(photo)} /></div>
      <div className="fixture-body">
        <p className="eyebrow">{fixture.label}</p>
        <h3>{fixture.home} <span className="vs">v</span> {fixture.away}</h3>
        <p>{formatStart(fixture.startsAt)}</p>
        <p className="muted">{fixture.venue}</p>
      </div>
    </li>
  );
}

export const RESULT_PHOTOS = ['wicket-huddle', 'trophy', 'diving-catch', 'umpire-six', 'run-out-dive', 'stumps'];

// `game` is one entry of match.history (a finished run of the demo match).
export function ResultCard({ game, photo }) {
  const photos = useMosaic();
  return (
    <li className="fixture-card">
      <div className="fixture-photo"><Photo src={photos.small(photo)} /></div>
      <div className="fixture-body">
        <p className="eyebrow">Match {game.cycle}</p>
        <p className="result-line"><span>{game.first.team}</span><span className="num">{game.first.runs}/{game.first.wickets} ({game.first.overs})</span></p>
        <p className="result-line"><span>{game.second.team}</span><span className="num">{game.second.runs}/{game.second.wickets} ({game.second.overs})</span></p>
        <p className="accent-line">{game.result}</p>
      </div>
    </li>
  );
}
