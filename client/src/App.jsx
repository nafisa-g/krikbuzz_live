import { useCallback, useEffect, useReducer, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import { initialMatchState, matchReducer } from './matchState.js';
import { useMatchSocket } from './useMatchSocket.js';
import { Link, navigate, usePath } from './router.jsx';
import Nav from './components/Nav.jsx';
import { PhotosContext } from './components/PlayerArt.jsx';
import { MosaicContext } from './images.js';
import Footer from './components/Footer.jsx';
import { liveView, teamOf } from './components/MatchCards.jsx';
import Home from './pages/Home.jsx';
import Matches from './pages/Matches.jsx';
import MatchCenter from './pages/MatchCenter.jsx';
import Players from './pages/Players.jsx';
import PlayerProfile from './pages/PlayerProfile.jsx';
import { Teams, TeamSquad } from './pages/Teams.jsx';
import LeaderboardPage from './pages/LeaderboardPage.jsx';
import Login from './pages/Login.jsx';
import Admin from './pages/Admin.jsx';

const MATCH_ID = 'demo';
const NO_PHOTOS = { players: [] };

export default function App() {
  const path = usePath();
  const [match, setMatch] = useState(null); // the match as loaded over HTTP
  const [loadError, setLoadError] = useState(null);
  const [fixtures, setFixtures] = useState(null);
  const [players, setPlayers] = useState(null);
  const [playersError, setPlayersError] = useState(null);
  const [photos, setPhotos] = useState(NO_PHOTOS);
  const [mosaic, setMosaic] = useState([]); // names of the photos in /mosaic
  const [user, setUser] = useState(null);
  const [state, dispatch] = useReducer(matchReducer, initialMatchState);

  const loadMatch = useCallback(async () => {
    setLoadError(null);
    try {
      const [matchData, chatData, boardData] = await Promise.all([
        api(`/api/matches/${MATCH_ID}`),
        api(`/api/matches/${MATCH_ID}/chat`),
        api(`/api/matches/${MATCH_ID}/leaderboard`),
      ]);
      dispatch({ type: 'chatHistory', messages: chatData.messages });
      dispatch({ type: 'leaderboard', leaderboard: boardData.leaderboard });
      dispatch({ type: 'summaries', summaries: matchData.match.summaries || [] });
      setMatch(matchData.match);
    } catch (error) {
      setLoadError(error.message);
    }
  }, []);

  const loadPlayers = useCallback(async () => {
    try {
      const data = await api(`/api/matches/${MATCH_ID}/players`);
      setPlayers(data.players);
      setPlayersError(null);
    } catch (error) {
      setPlayersError(error.message);
    }
  }, []);

  useEffect(() => { loadMatch(); }, [loadMatch]);

  // Things that load once: fixtures, the optional photo list, a saved login.
  useEffect(() => {
    api('/api/fixtures').then((data) => setFixtures(data.upcoming)).catch(() => setFixtures([]));
    fetch('/players/photos.json')
      .then((response) => response.json())
      .then((data) => setPhotos({ players: Array.isArray(data.players) ? data.players : [] }))
      .catch(() => {}); // no file: use the drawn artwork
    fetch('/mosaic/photos.json')
      .then((response) => response.json())
      .then((data) => setMosaic(Array.isArray(data.photos) ? data.photos : []))
      .catch(() => {}); // no file: gradients are shown instead of photos
    if (getToken()) {
      api('/api/auth/me')
        .then((data) => setUser(data.user))
        .catch((error) => { if (error.status === 401) setToken(null); });
    }
  }, []);

  // Player figures change with every ball; refresh them while a page that
  // shows them is open.
  const showsPlayers = path === '/players' || path === '/teams' || path.startsWith('/teams/');
  useEffect(() => {
    if (!showsPlayers) return undefined;
    loadPlayers();
    const timer = setInterval(loadPlayers, 15_000);
    return () => clearInterval(timer);
  }, [showsPlayers, loadPlayers]);

  // Connect once the match is loaded. Asking for everything since the start
  // of the current match fills the feed; later reconnects ask from the last ball.
  const since = match ? match.cycleStartSeq - 1 : null;
  const status = useMatchSocket(MATCH_ID, since, dispatch);

  // When a match ends, reload it shortly after so "Completed" shows the result.
  const lastBall = state.balls[state.balls.length - 1] || null;
  const matchEnded = Boolean(lastBall && lastBall.matchEnd);
  useEffect(() => {
    if (!matchEnded) return undefined;
    const timer = setTimeout(loadMatch, 2000);
    return () => clearTimeout(timer);
  }, [matchEnded, loadMatch]);

  function handleAuth(data) {
    setToken(data.token);
    setUser(data.user);
    navigate(data.user.role === 'admin' ? '/admin' : `/match/${MATCH_ID}`);
  }

  function logOut() {
    setToken(null);
    setUser(null);
  }

  function renderPage() {
    if (path === '/login') return <Login onAuth={handleAuth} />;

    if (loadError) {
      return (
        <div className="page page-narrow">
          <div className="state state-error" role="alert">
            <p>We could not load the match. {loadError}</p>
            <button type="button" className="btn btn-primary" onClick={loadMatch}>Try again</button>
          </div>
        </div>
      );
    }
    if (!match) {
      return (
        <div className="page" role="status">
          <div className="skeleton skeleton-hero" />
          <div className="skeleton" />
          <div className="skeleton" />
          <p className="visually-hidden">Loading the match…</p>
        </div>
      );
    }

    if (path === '/') return <Home match={match} balls={state.balls} fixtures={fixtures} />;
    if (path === '/matches') return <Matches match={match} balls={state.balls} fixtures={fixtures} />;
    if (path === `/match/${MATCH_ID}`) {
      return <MatchCenter matchId={MATCH_ID} match={match} state={state} status={status} user={user} dispatch={dispatch} />;
    }
    if (path === '/players') return <Players players={players} error={playersError} onRetry={loadPlayers} />;
    if (path.startsWith('/players/')) return <PlayerProfile key={path} matchId={MATCH_ID} slug={path.slice('/players/'.length)} />;
    if (path === '/teams') return <Teams players={players} error={playersError} onRetry={loadPlayers} />;
    if (path.startsWith('/teams/')) return <TeamSquad slug={path.slice('/teams/'.length)} players={players} error={playersError} onRetry={loadPlayers} />;
    if (path === '/leaderboard') return <LeaderboardPage rows={state.leaderboard} user={user} />;
    if (path === '/admin') return <Admin matchId={MATCH_ID} user={user} running={state.simulatorRunning ?? match.running} />;

    return (
      <div className="page page-narrow">
        <div className="state">
          <h1>Page not found</h1>
          <p className="muted">That page does not exist.</p>
          <Link to="/" className="btn btn-primary">Go to the home page</Link>
        </div>
      </div>
    );
  }

  // The score chip in the top bar, e.g. "TTN 51/1 (7.0)".
  let live = null;
  if (match) {
    const view = liveView(match, state.balls);
    live = { short: teamOf(match, view.battingTeam).short, runs: view.score.runs, wickets: view.score.wickets, overs: view.score.overs };
  }

  return (
    <PhotosContext.Provider value={photos}>
      <MosaicContext.Provider value={mosaic}>
        <div className="app">
          <a className="skip-link" href="#main">Skip to content</a>
          <Nav path={path} user={user} live={live} onLogout={logOut} />
          <main id="main">{renderPage()}</main>
          <Footer />
        </div>
      </MosaicContext.Provider>
    </PhotosContext.Provider>
  );
}
