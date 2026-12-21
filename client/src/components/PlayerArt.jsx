import { createContext, useContext, useState } from 'react';

// Which optional image files exist in /public/players (see its README).
export const PhotosContext = createContext({ players: [] });

const SKIN_TONES = ['#F2C9A1', '#E0A878', '#C68655', '#A66A3F', '#7B4A2A'];

// "Arjun Varma" -> "arjun-varma"
export function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// A stable number from a name, so each player always gets the same look.
function hash(name) {
  let value = 0;
  for (const char of name) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

export function initials(name) {
  return name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

// A portrait for a player. Shows the photo from /public/players when one is
// listed in photos.json; otherwise draws an illustrated portrait in the team
// colour. The drawing is also the fallback if a photo fails to load.
export default function PlayerArt({ name, color = '#8B5CF6', number, role = 'Batter', className = '' }) {
  const photos = useContext(PhotosContext);
  const [photoFailed, setPhotoFailed] = useState(false);
  const id = slug(name);

  if (photos.players.includes(id) && !photoFailed) {
    return (
      <img
        className={`art ${className}`}
        src={`/players/${id}.jpg`}
        alt=""
        loading="lazy"
        onError={() => setPhotoFailed(true)}
      />
    );
  }

  const seed = hash(name);
  const skin = SKIN_TONES[seed % SKIN_TONES.length];
  const headgear = role === 'Bowler' ? (seed % 2 === 0 ? 'cap' : 'band') : (seed % 3 === 0 ? 'cap' : 'helmet');

  return (
    <svg className={`art ${className}`} viewBox="0 0 200 250" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.95" />
          <stop offset="1" stopColor="#0B0D14" />
        </linearGradient>
        <linearGradient id={`kit-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} />
          <stop offset="1" stopColor="#161A26" />
        </linearGradient>
        <radialGradient id={`light-${id}`} cx="0.8" cy="0.1" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="200" height="250" fill={`url(#bg-${id})`} />
      <rect width="200" height="250" fill={`url(#light-${id})`} />
      {number != null && (
        <text x="192" y="92" textAnchor="end" fontSize="96" fontWeight="900" fill="#fff" opacity="0.14" fontFamily="system-ui, sans-serif">
          {number}
        </text>
      )}

      {/* shoulders and jersey */}
      <path d="M14 250 C14 196 56 176 100 176 C144 176 186 196 186 250 Z" fill={`url(#kit-${id})`} stroke="#fff" strokeOpacity="0.18" />
      <path d="M78 178 L100 206 L122 178 Z" fill="#0B0D14" opacity="0.55" />
      <path d="M38 204 L52 250 M162 204 L148 250" stroke="#fff" strokeOpacity="0.22" strokeWidth="4" />

      {/* neck and head */}
      <rect x="86" y="140" width="28" height="42" rx="10" fill={skin} />
      <rect x="86" y="158" width="28" height="24" fill="#000" opacity="0.18" />
      <ellipse cx="100" cy="112" rx="33" ry="39" fill={skin} />
      <path d="M100 73 A33 39 0 0 1 100 151 Z" fill="#000" opacity="0.1" />

      {headgear === 'helmet' && (
        <>
          <path d="M60 112 C58 60 142 60 140 112 L140 100 C120 92 80 92 60 100 Z" fill="#11131C" />
          <path d="M60 104 C80 94 120 94 140 104 L140 98 C120 88 80 88 60 98 Z" fill={color} />
          <path d="M66 118 H134 M66 128 H134 M68 138 H132" stroke="#C9CED8" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
          <path d="M64 108 V136 M136 108 V136" stroke="#C9CED8" strokeWidth="2.5" opacity="0.85" />
        </>
      )}
      {headgear === 'cap' && (
        <>
          <path d="M64 104 C62 62 138 62 136 104 Z" fill={color} />
          <path d="M64 104 C62 62 138 62 136 104 Z" fill="#000" opacity="0.25" />
          <path d="M60 104 H150 C150 96 140 94 132 96 Z" fill="#11131C" />
          <circle cx="100" cy="84" r="5" fill="#fff" opacity="0.8" />
        </>
      )}
      {headgear === 'band' && (
        <>
          <path d="M66 104 C62 64 138 64 134 104 C120 86 80 86 66 104 Z" fill="#11131C" />
          <rect x="66" y="96" width="68" height="9" rx="4" fill={color} />
        </>
      )}
    </svg>
  );
}
