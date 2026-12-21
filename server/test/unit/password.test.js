const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, verifyPassword } = require('../../src/lib/password');

test('a password verifies against its own hash only', async () => {
  const hash = await hashPassword('correct horse');
  assert.equal(await verifyPassword('correct horse', hash), true);
  assert.equal(await verifyPassword('wrong horse', hash), false);
});

test('the same password hashes differently each time (random salt)', async () => {
  assert.notEqual(await hashPassword('same'), await hashPassword('same'));
});

test('the hash does not contain the password and bad input is rejected', async () => {
  const hash = await hashPassword('hunter2-secret');
  assert.equal(hash.includes('hunter2'), false);
  assert.equal(await verifyPassword('x', 'not-a-hash'), false);
});
