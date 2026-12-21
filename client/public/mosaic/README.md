# Photos

The photos for the home page wall, the live card, the feature cards and the
match centre header.

`photos.json` lists the photos that exist in this folder. For those, the app
uses the files here. For any other photo it loads the copy hosted with the
original Lovable project (see `client/src/images.js`).

To download every photo into this folder and list them all in `photos.json`,
run this once from the project root, then commit the files:

    node scripts/fetch-images.mjs

Each photo has two files: `<name>-sm.jpg` (720 x 480, for tiles and cards) and
`<name>.jpg` (1536 x 1024, for full-width backgrounds).
