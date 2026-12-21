// Pure prediction rules: buckets, locking and scoring.

const BUCKETS = ['0-5', '6-10', '11+'];

function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

// 10 points for the right bucket, 3 for a neighbouring bucket, otherwise 0.
function pointsFor(predictedBucket, actualRuns) {
  const predicted = BUCKETS.indexOf(predictedBucket);
  const actual = BUCKETS.indexOf(bucketForRuns(actualRuns));
  if (predicted === -1) return 0;
  const distance = Math.abs(predicted - actual);
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

// A prediction is locked once its over has started (or its innings has passed).
// `position` is { innings, startedOver } from simulator.currentPosition().
function isLocked(prediction, position) {
  if (prediction.innings < position.innings) return true;
  if (prediction.innings > position.innings) return false;
  return prediction.over <= position.startedOver;
}

// Returns an error message, or null when the input is valid.
function validatePrediction(body, maxOvers = 20) {
  const { innings, over, bucket } = body || {};
  if (innings !== 1 && innings !== 2) return 'innings must be 1 or 2';
  if (!Number.isInteger(over) || over < 1 || over > maxOvers) return `over must be an integer from 1 to ${maxOvers}`;
  if (!BUCKETS.includes(bucket)) return `bucket must be one of: ${BUCKETS.join(', ')}`;
  return null;
}

module.exports = { BUCKETS, bucketForRuns, pointsFor, isLocked, validatePrediction };
