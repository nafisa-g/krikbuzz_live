import { useEffect, useRef, useState } from 'react';

// Keeps a WebSocket to /ws open for one match and reconnects on its own.
//
// The key idea: we remember the seq of the last ball we received. Every time
// we (re)connect we send it as ?since=<seq>, and the server first replays
// every ball we missed, in order, then carries on with live balls. The first
// connection works the same way, which is how the feed gets filled on load.
//
// Returns 'connecting' | 'live' | 'reconnecting'.
export function useMatchSocket(matchId, initialSince, onMessage) {
  const [status, setStatus] = useState('connecting');
  const lastSeqRef = useRef(0);
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;

  useEffect(() => {
    if (initialSince === null) return undefined; // match not loaded yet
    lastSeqRef.current = Math.max(lastSeqRef.current, initialSince);

    let socket = null;
    let retryTimer = null;
    let pingTimer = null;
    let attempts = 0;
    let stopped = false;

    function connect() {
      clearTimeout(retryTimer);
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${protocol}://${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      socket = new WebSocket(url);
      const thisSocket = socket;

      thisSocket.onopen = () => {
        attempts = 0;
        setStatus('live');
        // A small ping keeps idle proxies (and free hosting) from closing us.
        pingTimer = setInterval(() => {
          if (thisSocket.readyState === WebSocket.OPEN) thisSocket.send('{"type":"ping"}');
        }, 25_000);
      };

      thisSocket.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }
        if (message.type === 'ball') {
          if (message.seq <= lastSeqRef.current) return; // already have it
          lastSeqRef.current = message.seq;
        }
        handlerRef.current(message);
      };

      thisSocket.onerror = () => thisSocket.close();

      thisSocket.onclose = () => {
        clearInterval(pingTimer);
        if (stopped || thisSocket !== socket) return;
        setStatus('reconnecting');
        // Back off: 0.5s, 1s, 2s, 4s, then every 8s, plus a little randomness
        // so thousands of fans do not all reconnect in the same instant.
        const delay = Math.min(8000, 500 * 2 ** attempts) + Math.random() * 300;
        attempts += 1;
        retryTimer = setTimeout(connect, delay);
      };
    }

    // Back online, or the tab is visible again: do not wait for the timer.
    function reconnectNow() {
      const down = !socket || socket.readyState === WebSocket.CLOSING || socket.readyState === WebSocket.CLOSED;
      if (!stopped && down && document.visibilityState === 'visible') {
        attempts = 0;
        connect();
      }
    }

    connect();
    window.addEventListener('online', reconnectNow);
    document.addEventListener('visibilitychange', reconnectNow);

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      window.removeEventListener('online', reconnectNow);
      document.removeEventListener('visibilitychange', reconnectNow);
      if (socket) socket.close();
    };
  }, [matchId, initialSince]);

  return status;
}
