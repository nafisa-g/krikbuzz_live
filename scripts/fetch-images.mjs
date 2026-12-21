// Downloads every photo (two sizes each) from the Lovable project into
// client/public/mosaic and lists them in photos.json, so the app serves its
// own copies and does not depend on another site being up.
//
// Run once from the project root:   node scripts/fetch-images.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://cricket-mosaic-matchday.lovable.app/__l5e/assets-v1';
const FILES = [
  '40400d2c-80a7-436c-bf2e-f1a06d153358/ball-sm.jpg',
  'cd4912b4-486e-4729-8191-de0a28d9224a/ball.jpg',
  '9d272ebe-cb6e-45e6-b439-325ae8fff005/big-six-sm.jpg',
  '612171f0-0e32-4d26-9517-f7078553f8a0/big-six.jpg',
  'ebf31f93-fcac-4a48-a921-d13beb2f6567/cover-drive-sm.jpg',
  '5aa6de38-967c-4776-b2be-6aa72edbf2b4/cover-drive.jpg',
  '67ae40a1-1cdf-4cc3-84a6-74aedcb0c61e/crowd-sm.jpg',
  '417a01df-f75f-4151-96c6-23e642f5dfc1/crowd.jpg',
  '3b8368de-e982-44ea-8f07-bcefe5b4d6a7/diving-catch-sm.jpg',
  '995677ad-ef4d-4a3b-ad47-44d16f75967c/diving-catch.jpg',
  '093cc2e4-621b-4a95-9c11-03f5718aa019/fan-phone-sm.jpg',
  'd95e7dd7-3030-439b-883d-469fc04e259e/fan-phone.jpg',
  '821c4933-024e-4c62-b902-2042cec2a8cf/fast-bowler-sm.jpg',
  '980e8b23-4114-46c4-a164-2c2acfb017fd/fast-bowler.jpg',
  '4cf0ba60-4f56-4b8e-aad4-efa75c33ee94/gully-cricket-sm.jpg',
  '4f42b3d0-2958-4e3b-92c1-c12cfc3a5f6e/gully-cricket.jpg',
  'de6695bf-20a1-4791-86f6-f2302ad0c39f/helmet-portrait-sm.jpg',
  '490a5d40-a5ca-4953-8a50-07b51555c2e6/helmet-portrait.jpg',
  'b73057a3-8f8c-4996-a7e2-8eb1bcd13bad/keeper-sm.jpg',
  'bca98a8a-0232-4ad1-9b85-f12cc13c2cfa/keeper.jpg',
  'ebc8338c-2a12-496a-b05e-dc6fbce8342f/pitch-dusk-sm.jpg',
  'd684d55e-ac6f-4481-94c1-8f91d16e5c8a/pitch-dusk.jpg',
  '2024a9f9-68da-4d91-96ad-4ff139c4034e/run-out-dive-sm.jpg',
  '809bc017-1a99-46d8-96df-b7bc8d83739a/run-out-dive.jpg',
  '96aa785d-7ee3-435a-a948-f1aa72d8cde3/spinner-grip-sm.jpg',
  'f5ad1348-bb40-4012-b837-9debcb4875da/spinner-grip.jpg',
  'd3a7aa19-fcc4-4ab1-bdc0-9ed7c5e1c3fe/stadium-night-sm.jpg',
  '1559f374-8a4c-4330-86f1-549b1ea04221/stadium-night.jpg',
  '77d0282b-60be-43c6-9170-4cfe86317e4d/stumps-sm.jpg',
  'ccd3744b-ff29-4fec-9fec-191fe02c1b9a/stumps.jpg',
  '7b079af0-b64c-4da6-a879-57b868a087ad/trophy-sm.jpg',
  '1a092bcc-9398-4563-b4d2-c7218b09cffb/trophy.jpg',
  '836be032-a116-4b5a-8324-4a9a4fb2a3c1/umpire-six-sm.jpg',
  'e9001167-663e-4127-a429-9fc18eb47652/umpire-six.jpg',
  '4e8adde3-ec6e-4d19-afa7-e79991d9a48d/wicket-huddle-sm.jpg',
  '86f3d5d5-42ec-4fc5-bda2-74c0459dc951/wicket-huddle.jpg',
];

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'public', 'mosaic');
await mkdir(outDir, { recursive: true });

let failed = 0;
const saved = new Set();
for (const file of FILES) {
  const name = path.basename(file);
  try {
    const response = await fetch(`${BASE}/${file}`);
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !type.startsWith('image/')) throw new Error(`HTTP ${response.status} (${type})`);
    await writeFile(path.join(outDir, name), Buffer.from(await response.arrayBuffer()));
    saved.add(name.replace(/(-sm)?\.jpg$/, ''));
    console.log(`saved   ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAILED  ${name}: ${error.message}`);
  }
}
// photos.json tells the app which photos exist. Keep the names already in it
// (photos you added yourself) and add the ones just downloaded.
const listPath = path.join(outDir, 'photos.json');
let existing = [];
try {
  existing = JSON.parse(await readFile(listPath, 'utf8')).photos || [];
} catch {
  // no list yet
}
const photos = [...new Set([...existing, ...saved])];
await writeFile(listPath, `${JSON.stringify({ photos }, null, 2)}\n`);

console.log(failed === 0 ? `\nAll ${FILES.length} photos saved to client/public/mosaic` : `\n${failed} photo(s) failed. Run the script again.`);
process.exitCode = failed === 0 ? 0 : 1;
