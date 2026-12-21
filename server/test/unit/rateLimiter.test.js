const test = require('node:test');
const assert = require('node:assert/strict');
const { RateLimiter } = require('../../src/lib/rateLimiter');

test('allows 5 in 10 seconds and blocks the 6th', () => {
  const limiter = new RateLimiter({ limit: 5, windowMs: 10_000 });
  for (let i = 0; i < 5; i += 1) assert.equal(limiter.tryConsume('fan', 1000 + i).ok, true);
  const sixth = limiter.tryConsume('fan', 1010);
  assert.equal(sixth.ok, false);
  assert.equal(sixth.retryAfterMs, 9990); // until the first hit leaves the window
});

test('allows again once the window has moved on', () => {
  const limiter = new RateLimiter({ limit: 5, windowMs: 10_000 });
  for (let i = 0; i < 5; i += 1) limiter.tryConsume('fan', 1000);
  assert.equal(limiter.tryConsume('fan', 10_999).ok, false);
  assert.equal(limiter.tryConsume('fan', 11_000).ok, true);
});

test('each key has its own count', () => {
  const limiter = new RateLimiter({ limit: 1, windowMs: 10_000 });
  assert.equal(limiter.tryConsume('a', 0).ok, true);
  assert.equal(limiter.tryConsume('b', 0).ok, true);
  assert.equal(limiter.tryConsume('a', 1).ok, false);
});

test('a blocked attempt does not extend the block', () => {
  const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });
  limiter.tryConsume('a', 0);
  limiter.tryConsume('a', 900); // blocked
  assert.equal(limiter.tryConsume('a', 1001).ok, true);
});

test('sweep removes idle keys', () => {
  const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });
  limiter.tryConsume('a', 0);
  limiter.sweep(5000);
  assert.equal(limiter.hits.size, 0);
});
