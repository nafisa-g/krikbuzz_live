// Small wrapper around fetch for our JSON API.

const TOKEN_KEY = 'krikbuzz_token';
let memoryToken = null; // used when localStorage is blocked (private mode)

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || memoryToken;
  } catch {
    return memoryToken;
  }
}

export function setToken(token) {
  memoryToken = token;
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage unavailable: the token lives in memory until the tab closes.
  }
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status; // 0 means the request never reached the server
  }
}

// api('/api/matches/demo/chat', { method: 'POST', body: { text } })
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'You seem to be offline. Check your connection and try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // A 5xx with no JSON body did not come from our server's code: the server
    // is down or still starting (in development, Vite's proxy answers 500).
    const fallback = response.status >= 500
      ? 'The server is not answering. It may be starting up or stopped.'
      : `Something went wrong (${response.status}).`;
    throw new ApiError(response.status, data?.error || fallback);
  }
  return data;
}
