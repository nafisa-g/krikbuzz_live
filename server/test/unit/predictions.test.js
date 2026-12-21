const test = require('node:test');
const assert = require('node:assert/strict');
const { bucketForRuns, pointsFor, isLocked, validatePrediction } = require('../../src/lib/predictions');

test('runs map to the right bucket at the edges', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(36), '11+');
});

test('10 points for the right bucket, 3 for the next one, 0 otherwise', () => {
  assert.equal(pointsFor('6-10', 8), 10);
  assert.equal(pointsFor('0-5', 8), 3);
  assert.equal(pointsFor('11+', 8), 3);
  assert.equal(pointsFor('0-5', 15), 0);
  assert.equal(pointsFor('11+', 2), 0);
  assert.equal(pointsFor('nonsense', 2), 0);
});

test('an over is locked once it has started', () => {
  const position = { innings: 1, startedOver: 4 }; // over 4 is being bowled
  assert.equal(isLocked({ innings: 1, over: 3 }, position), true);
  assert.equal(isLocked({ innings: 1, over: 4 }, position), true);
  assert.equal(isLocked({ innings: 1, over: 5 }, position), false);
  assert.equal(isLocked({ innings: 2, over: 1 }, position), false);
});

test('first innings overs are locked during the second innings', () => {
  assert.equal(isLocked({ innings: 1, over: 20 }, { innings: 2, startedOver: 0 }), true);
  assert.equal(isLocked({ innings: 2, over: 1 }, { innings: 2, startedOver: 0 }), false);
});

test('everything is locked once the match is over', () => {
  assert.equal(isLocked({ innings: 2, over: 20 }, { innings: 3, startedOver: 0 }), true);
});

test('validation rejects bad input', () => {
  assert.equal(validatePrediction({ innings: 1, over: 5, bucket: '6-10' }), null);
  assert.match(validatePrediction({ innings: 3, over: 5, bucket: '6-10' }), /innings/);
  assert.match(validatePrediction({ innings: 1, over: 0, bucket: '6-10' }), /over/);
  assert.match(validatePrediction({ innings: 1, over: 21, bucket: '6-10' }), /over/);
  assert.match(validatePrediction({ innings: 1, over: '5', bucket: '6-10' }), /over/);
  assert.match(validatePrediction({ innings: 1, over: 5, bucket: '5-10' }), /bucket/);
  assert.match(validatePrediction(undefined), /innings/);
});
