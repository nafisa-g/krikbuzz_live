// A very small router, so the app needs no routing library.
// It keeps the current path in React state and listens for back/forward.
import { useEffect, useState } from 'react';

const listeners = new Set();

export function navigate(path) {
  if (path !== window.location.pathname) {
    window.history.pushState(null, '', path);
    window.scrollTo(0, 0);
  }
  listeners.forEach((listener) => listener());
}

export function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    listeners.add(update);
    window.addEventListener('popstate', update); // browser back / forward
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return path;
}

// A normal <a href>, so it can be opened in a new tab or copied, but a plain
// click changes the page without reloading.
export function Link({ to, className, children, ...rest }) {
  function onClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate(to);
  }
  return <a href={to} className={className} onClick={onClick} {...rest}>{children}</a>;
}
