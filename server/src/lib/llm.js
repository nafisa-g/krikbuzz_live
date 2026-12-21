// A tiny client for any OpenAI-compatible chat completions API
// (Groq, OpenRouter and Gemini all offer one), with budgets.
//
// chat() NEVER throws. It returns the reply text, or null when the LLM is
// disabled, over budget, slow, or returns an error. Every caller has a
// non-AI fallback for null, so an LLM outage cannot break the app.

function todayKey() {
  return new Date().toISOString().slice(0, 10); // "2026-12-21"
}

function createLlm({ baseUrl, apiKey, model, rpmBackground, dailyBackground, dailyInteractive, reasoningEffort = '', reasoningTokens = 600, modelBackground = '', backgroundGapSeconds = 0 }) {
  const enabled = Boolean(baseUrl && apiKey && model);

  // Two separate daily budgets, so commentary on a busy day cannot use up
  // the calls that Ask the match and moderation need.
  const dailyLimit = { background: dailyBackground, interactive: dailyInteractive };
  let day = todayKey();
  let usedToday = { background: 0, interactive: 0 };
  let backgroundCallTimes = []; // timestamps in the last minute
  let lastBackgroundCall = 0;

  function withinBudget(kind) {
    if (todayKey() !== day) {
      day = todayKey();
      usedToday = { background: 0, interactive: 0 };
    }
    if (usedToday[kind] >= dailyLimit[kind]) return false;
    if (kind === 'background') {
      // Spread a small daily allowance across the day instead of spending it
      // all in the first few minutes.
      if (Date.now() - lastBackgroundCall < backgroundGapSeconds * 1000) return false;
      const oneMinuteAgo = Date.now() - 60_000;
      backgroundCallTimes = backgroundCallTimes.filter((time) => time > oneMinuteAgo);
      if (backgroundCallTimes.length >= rpmBackground) return false;
      backgroundCallTimes.push(Date.now());
      lastBackgroundCall = Date.now();
    }
    usedToday[kind] += 1;
    return true;
  }

  // Print each kind of failure once, so a wrong key or model name is visible
  // in the server log without filling it. The key itself is never printed.
  const warned = new Set();
  function warnOnce(reason) {
    if (warned.has(reason)) return;
    warned.add(reason);
    console.warn(`LLM call failed (${reason}). The app carries on without AI text for that call.`);
  }

  async function chat({ kind, system, user, maxTokens = 100, timeoutMs = 4000 }) {
    if (!enabled || !withinBudget(kind)) return null;
    const requestBody = {
      model: kind === 'background' && modelBackground ? modelBackground : model,
      temperature: 0.2,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    };
    // A reasoning model spends tokens thinking before it writes the answer,
    // and that thinking counts against max_tokens. Without extra room a short
    // limit is used up by the thinking and the answer comes back empty.
    if (reasoningEffort) {
      requestBody.reasoning_effort = reasoningEffort;
      requestBody.max_tokens = maxTokens + reasoningTokens;
    }
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(timeoutMs), // give up instead of hanging
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const detail = typeof body?.error?.message === 'string' ? `: ${body.error.message.slice(0, 160)}` : '';
        warnOnce(`HTTP ${response.status}${detail}`);
        return null;
      }
      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text === 'string' && text.trim()) return text.trim();
      warnOnce(`empty reply, finish reason "${data?.choices?.[0]?.finish_reason}"`);
      return null;
    } catch (error) {
      warnOnce(error.name === 'TimeoutError' ? 'timed out' : 'network error');
      return null;
    }
  }

  return { enabled, chat, usage: () => ({ day, ...usedToday }) };
}

module.exports = { createLlm };
