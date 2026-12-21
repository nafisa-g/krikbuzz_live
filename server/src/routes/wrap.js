// Express 4 does not catch errors thrown inside async handlers.
// wrap() forwards them to the error handler in app.js.
function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

module.exports = { wrap };
