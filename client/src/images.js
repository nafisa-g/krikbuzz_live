// Photos for the wall, cards and backgrounds.
//
// Every photo has two sizes: small (720 x 480) for tiles and cards, and large
// (1536 x 1024) for full-width backgrounds.
//
// Where a photo comes from:
//   1. client/public/mosaic, if photos.json in that folder lists its name.
//      These are served by our own server.
//   2. Otherwise the copy hosted with the original Lovable design (REMOTE).
// Run `node scripts/fetch-images.mjs` to download every photo into
// client/public/mosaic, so nothing depends on the second source.
import { createContext, useContext } from 'react';

const REMOTE_BASE = 'https://cricket-mosaic-matchday.lovable.app/__l5e/assets-v1';

// name -> [id of the small file, id of the large file] on REMOTE_BASE.
const REMOTE = {
  'ball': ['40400d2c-80a7-436c-bf2e-f1a06d153358', 'cd4912b4-486e-4729-8191-de0a28d9224a'],
  'big-six': ['9d272ebe-cb6e-45e6-b439-325ae8fff005', '612171f0-0e32-4d26-9517-f7078553f8a0'],
  'cover-drive': ['ebf31f93-fcac-4a48-a921-d13beb2f6567', '5aa6de38-967c-4776-b2be-6aa72edbf2b4'],
  'crowd': ['67ae40a1-1cdf-4cc3-84a6-74aedcb0c61e', '417a01df-f75f-4151-96c6-23e642f5dfc1'],
  'diving-catch': ['3b8368de-e982-44ea-8f07-bcefe5b4d6a7', '995677ad-ef4d-4a3b-ad47-44d16f75967c'],
  'fan-phone': ['093cc2e4-621b-4a95-9c11-03f5718aa019', 'd95e7dd7-3030-439b-883d-469fc04e259e'],
  'fast-bowler': ['821c4933-024e-4c62-b902-2042cec2a8cf', '980e8b23-4114-46c4-a164-2c2acfb017fd'],
  'gully-cricket': ['4cf0ba60-4f56-4b8e-aad4-efa75c33ee94', '4f42b3d0-2958-4e3b-92c1-c12cfc3a5f6e'],
  'helmet-portrait': ['de6695bf-20a1-4791-86f6-f2302ad0c39f', '490a5d40-a5ca-4953-8a50-07b51555c2e6'],
  'keeper': ['b73057a3-8f8c-4996-a7e2-8eb1bcd13bad', 'bca98a8a-0232-4ad1-9b85-f12cc13c2cfa'],
  'pitch-dusk': ['ebc8338c-2a12-496a-b05e-dc6fbce8342f', 'd684d55e-ac6f-4481-94c1-8f91d16e5c8a'],
  'run-out-dive': ['2024a9f9-68da-4d91-96ad-4ff139c4034e', '809bc017-1a99-46d8-96df-b7bc8d83739a'],
  'spinner-grip': ['96aa785d-7ee3-435a-a948-f1aa72d8cde3', 'f5ad1348-bb40-4012-b837-9debcb4875da'],
  'stadium-night': ['d3a7aa19-fcc4-4ab1-bdc0-9ed7c5e1c3fe', '1559f374-8a4c-4330-86f1-549b1ea04221'],
  'stumps': ['77d0282b-60be-43c6-9170-4cfe86317e4d', 'ccd3744b-ff29-4fec-9fec-191fe02c1b9a'],
  'trophy': ['7b079af0-b64c-4da6-a879-57b868a087ad', '1a092bcc-9398-4563-b4d2-c7218b09cffb'],
  'umpire-six': ['836be032-a116-4b5a-8324-4a9a4fb2a3c1', 'e9001167-663e-4127-a429-9fc18eb47652'],
  'wicket-huddle': ['4e8adde3-ec6e-4d19-afa7-e79991d9a48d', '86f3d5d5-42ec-4fc5-bda2-74c0459dc951'],
};

// The names listed in /mosaic/photos.json, loaded once by App.jsx.
export const MosaicContext = createContext([]);

// Returns helpers that turn a photo name into a URL.
export function useMosaic() {
  const local = useContext(MosaicContext);
  const extras = local.filter((name) => !(name in REMOTE)); // photos you added yourself
  const names = [...Object.keys(REMOTE), ...extras];
  const has = (name) => names.includes(name);

  const url = (name, size) => {
    if (!name || !has(name)) return null;
    const file = size === 'small' ? `${name}-sm.jpg` : `${name}.jpg`;
    if (local.includes(name)) return `/mosaic/${file}`;
    return `${REMOTE_BASE}/${REMOTE[name][size === 'small' ? 0 : 1]}/${file}`;
  };

  return {
    names, // every photo, for the wall
    has,
    // The first name in `wanted` that exists, or null.
    first: (wanted) => wanted.find(has) || null,
    small: (name) => url(name, 'small'),
    large: (name) => url(name, 'large'),
  };
}
