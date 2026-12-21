import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';

const MAX_LENGTH = 280;

export default function Chat({ matchId, user, messages }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  async function send(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    try {
      // The message appears when the server broadcasts it back over the
      // WebSocket, so a blocked message never shows up, even for its author.
      await api(`/api/matches/${matchId}/chat`, { method: 'POST', body: { text: trimmed } });
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <h2 className="visually-hidden">Fan chat</h2>
      <p className="hint hint-top">Messages are checked by AI moderation before anyone sees them.</p>
      <ul className="chat" ref={listRef} role="log" aria-live="polite" aria-label="Chat messages" tabIndex={0}>
        {messages.length === 0 && <li className="empty">No messages yet. Say something about the match.</li>}
        {messages.map((message) => (
          <li key={message.id} className="chat-message">
            <span className="chat-name">{message.userName}</span>
            <span className="chat-text">{message.text}</span>
          </li>
        ))}
      </ul>

      {user ? (
        <form className="row-form" onSubmit={send}>
          <label className="visually-hidden" htmlFor="chat-input">Your message</label>
          <input
            id="chat-input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={MAX_LENGTH}
            placeholder="Say something…"
            autoComplete="off"
          />
          <button type="submit" className="btn btn-primary" disabled={sending || !text.trim()}>
            {sending ? 'Sending…' : 'Send'}
          </button>
        </form>
      ) : (
        <p className="hint">
          <Link to="/login" className="link">Log in</Link> to join the chat.
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
