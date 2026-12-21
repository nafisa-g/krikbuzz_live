// The guardrail shared by every AI feature.
//
// Rule: a piece of AI text is only shown if every number in it also appears
// in the data we gave the model. If the model writes "45" and no 45 exists in
// the source data, the text is thrown away and we fall back to our own text.
//
// Known limit: it checks that a number EXISTS in the data, not that it is
// attached to the right thing. It catches invented numbers, which is the
// common failure, but not every possible mix-up.

const NUMBER_PATTERN = /\d+(?:\.\d+)?/g;

function numbersIn(text) {
  return (String(text).match(NUMBER_PATTERN) || []).map(Number);
}

// `sources` is any mix of objects and strings the model was allowed to read.
function isGrounded(text, ...sources) {
  const allowed = new Set();
  for (const source of sources) {
    const asText = typeof source === 'string' ? source : JSON.stringify(source);
    for (const number of numbersIn(asText)) allowed.add(number);
  }
  return numbersIn(text).every((number) => allowed.has(number));
}

module.exports = { numbersIn, isGrounded };
