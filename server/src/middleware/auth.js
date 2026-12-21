// Bearer-token auth and role checks. Roles are enforced here, on the server;
// the client hiding a button is never the protection.
const jwt = require('jsonwebtoken');
const { User } = require('../models');

function createAuth(jwtSecret) {
  function signToken(user) {
    return jwt.sign({ sub: String(user._id) }, jwtSecret, { algorithm: 'HS256', expiresIn: '7d' });
  }

  // Returns the user for a valid "Authorization: Bearer <token>" header, else null.
  // The role is read from the database on every request, not from the token,
  // so a demoted or deleted user loses access straight away.
  async function userFromRequest(req) {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return null;
    try {
      const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      return await User.findById(payload.sub).lean();
    } catch {
      return null; // bad signature, expired, or malformed id
    }
  }

  async function requireAuth(req, res, next) {
    req.user = await userFromRequest(req);
    if (!req.user) return res.status(401).json({ error: 'Log in to do this' });
    next();
  }

  // Attaches req.user when a valid token is sent, but lets guests through.
  async function optionalAuth(req, res, next) {
    req.user = await userFromRequest(req);
    next();
  }

  // Use after requireAuth.
  function requireRole(role) {
    return (req, res, next) => {
      if (req.user.role !== role) return res.status(403).json({ error: `Only a ${role} can do this` });
      next();
    };
  }

  return { signToken, requireAuth, optionalAuth, requireRole };
}

module.exports = { createAuth };
