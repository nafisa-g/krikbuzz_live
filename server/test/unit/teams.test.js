const test = require('node:test');
const assert = require('node:assert/strict');
const { TEAMS, PROFILES, profileOf, roleOf } = require('../../src/lib/teams');

test('every player has a profile, and only wicketkeepers have no bowling style', () => {
  for (const team of TEAMS) {
    assert.equal(team.players.length, 11);
    team.players.forEach((name, index) => {
      const profile = profileOf(name);
      assert.ok(profile.age >= 18 && profile.age <= 45, `${name} age`);
      assert.match(profile.bats, /^(Right|Left)-hand bat$/);
      assert.ok(profile.before.matches > 0 && profile.before.runs > 0 && profile.before.wickets >= 0, `${name} earlier seasons`);
      assert.equal(profile.bowls === null, roleOf(index) === 'Wicketkeeper', `${name} bowling style`);
    });
  }
  assert.equal(Object.keys(PROFILES).length, 22);
});

test('an unknown name gets an empty profile instead of an error', () => {
  assert.deepEqual(profileOf('Nobody'), { age: null, bats: null, bowls: null, before: { matches: 0, runs: 0, wickets: 0 } });
});
