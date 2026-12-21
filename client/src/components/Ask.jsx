import { useState } from 'react';
import { api } from '../api.js';

const SUGGESTIONS = ['Who is the top scorer?', 'How many sixes?', 'Who was the last wicket?', 'Who is the best bowler?'];

export default function Ask({ matchId }) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState(null);
  const [answers, setAnswers] = useState([]); // newest first

  async function ask(text) {
    const trimmed = text.trim();
    if (!trimmed || asking) return;
    setError(null);
    setAsking(true);
    try {
      const data = await api(`/api/matches/${matchId}/ask`, { method: 'POST', body: { question: trimmed } });
      setAnswers((previous) => [{ id: Date.now(), question: trimmed, ...data }, ...previous].slice(0, 20));
      setQuestion('');
    } catch (err) {
      setError(err.message);
    } finally {
      setAsking(false);
    }
  }

  return (
    <>
      <h2 className="visually-hidden">Ask the match</h2>
      <form className="row-form" onSubmit={(event) => { event.preventDefault(); ask(question); }}>
        <label className="visually-hidden" htmlFor="ask-input">Your question about this match</label>
        <input
          id="ask-input"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={300}
          placeholder="Who is the top scorer?"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary" disabled={asking || !question.trim()}>
          {asking ? 'Checking…' : 'Ask'}
        </button>
      </form>

      <ul className="suggestions" aria-label="Example questions">
        {SUGGESTIONS.map((suggestion) => (
          <li key={suggestion}>
            <button type="button" className="suggestion" disabled={asking} onClick={() => ask(suggestion)}>{suggestion}</button>
          </li>
        ))}
      </ul>

      {error && <p className="error" role="alert">{error}</p>}

      <div aria-live="polite">
        {asking && <p className="empty">Checking the scorecard…</p>}
        {answers.length === 0 && !asking && (
          <p className="empty">Answers come only from this match's ball-by-ball data. If the data cannot answer, it says so.</p>
        )}
        <ul className="answers">
          {answers.map((item) => (
            <li key={item.id} className={item.source === 'refused' ? 'answer answer-refused' : 'answer'}>
              <p className="answer-q">{item.question}</p>
              <p className="answer-a">{item.answer}</p>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
