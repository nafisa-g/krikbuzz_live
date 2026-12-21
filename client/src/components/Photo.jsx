import { useState } from 'react';

// A decorative photo. With no `src`, or if the file is broken, it renders nothing,
// and the gradient behind it (set in CSS on the parent) shows instead, so a
// missing image never looks like a broken page.
export default function Photo({ src, className = '', lazy = true }) {
  const [failed, setFailed] = useState(false);
  if (failed || !src) return null;
  return (
    <img
      className={`photo ${className}`}
      src={src}
      alt=""
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
