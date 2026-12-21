// POST /api/auth/signup and POST /api/auth/login.
const express = require('express');
const { User } = require('../models');
const { hashPassword, verifyPassword } = require('../lib/password');
const { wrap } = require('./wrap');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// A hash of a throwaway password. Login checks against it when the email is
// unknown, so "no such user" takes as long as "wrong password".
const dummyHash = hashPassword('not-a-real-password');

function publicUser(user) {
  return { id: String(user._id), email: user.email, name: user.name, role: user.role };
}

function createAuthRouter({ auth, demoFanEmail }) {
  const router = express.Router();

  router.post('/signup', wrap(async (req, res) => {
    const { email, password, name } = req.body || {};
    // typeof checks matter: they stop objects like { "$gt": "" } reaching MongoDB.
    if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim()) || email.length > 254) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be 6 to 128 characters' });
    }
    if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 40) {
      return res.status(400).json({ error: 'Name must be 1 to 40 characters' });
    }

    try {
      // The role is never read from the request: everyone who signs up is a fan.
      const user = await User.create({
        email: email.trim().toLowerCase(),
        name: name.trim(),
        passwordHash: await hashPassword(password),
        role: 'fan',
      });
      res.status(201).json({ token: auth.signToken(user), user: publicUser(user) });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: 'An account with this email already exists' });
      throw error;
    }
  }));

  router.post('/login', wrap(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    const passwordOk = await verifyPassword(password, user ? user.passwordHash : await dummyHash);
    if (!user || !passwordOk) return res.status(401).json({ error: 'Wrong email or password' });
    res.json({ token: auth.signToken(user), user: publicUser(user) });
  }));

  // One-click "Demo Fan" login for people trying the app. It only ever logs
  // in the seeded demo account, which has the fan role, so it grants nothing
  // a normal signup would not.
  router.post('/demo', wrap(async (req, res) => {
    const user = demoFanEmail ? await User.findOne({ email: demoFanEmail.toLowerCase(), role: 'fan' }) : null;
    if (!user) return res.status(404).json({ error: 'The demo account is not set up on this server' });
    res.json({ token: auth.signToken(user), user: publicUser(user) });
  }));

  router.get('/me', auth.requireAuth, (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  return router;
}

module.exports = { createAuthRouter };
