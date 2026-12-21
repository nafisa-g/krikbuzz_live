// Entry point: `node src/index.js`.
const config = require('./config');
const { startServer } = require('./server');

// Starts a temporary MongoDB in memory and points the config at it.
// Its data is lost when the server stops.
async function useMemoryMongo() {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const memoryMongo = await MongoMemoryServer.create();
  config.mongoUri = memoryMongo.getUri('krikbuzz');
  return memoryMongo;
}

// True for "could not reach the database" and "wrong user name or password".
function isDatabaseConnectionError(error) {
  return error.name === 'MongooseServerSelectionError' || error.name === 'MongoServerSelectionError' || error.code === 8000 || error.codeName === 'AuthenticationFailed';
}

async function main() {
  // Local development without a database: if MONGODB_URI is not set, use a
  // temporary MongoDB in memory. Production must set MONGODB_URI.
  let memoryMongo = null;
  if (!process.env.MONGODB_URI && !config.isProduction) {
    console.log('MONGODB_URI is not set: starting a temporary in-memory MongoDB (first run downloads it, please wait)...');
    memoryMongo = await useMemoryMongo();
  }

  let started;
  try {
    started = await startServer(config);
  } catch (error) {
    // In development, a database we cannot reach must not stop the site from
    // opening: say why, then carry on with the in-memory database.
    if (config.isProduction || memoryMongo || !isDatabaseConnectionError(error)) throw error;
    console.warn('\nCould not connect to the database in MONGODB_URI:');
    console.warn(`  ${error.message.split('\n')[0]}`);
    console.warn('Usual causes: this computer\'s IP address is not allowed in Atlas (Network Access), the password in the address is wrong, or there is no internet.');
    console.warn('Carrying on with a temporary in-memory MongoDB. Nothing is saved to your real database until this is fixed.\n');
    await require('mongoose').disconnect().catch(() => {});
    memoryMongo = await useMemoryMongo();
    started = await startServer(config);
  }
  const { close } = started;

  // Hosts send SIGTERM before stopping the process; finish cleanly.
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, async () => {
      await close().catch(() => {});
      if (memoryMongo) await memoryMongo.stop().catch(() => {});
      process.exit(0);
    });
  }
}

main().catch((error) => {
  if (error.name === 'MongooseServerSelectionError') {
    console.error('Could not connect to MongoDB. Check MONGODB_URI in .env: is the database running and reachable?');
  } else {
    console.error('Failed to start:', error);
  }
  process.exit(1);
});
