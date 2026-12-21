// Fictional teams for the simulated demo match.
// Players 0-10 are the batting order; players 6-10 are the five bowlers.
const TEAMS = [
  {
    name: 'Royals',
    short: 'RYL',
    color: '#3B82F6',
    players: [
      'Arjun Varma', 'Kabir Shetty', 'Rohan Iyer', 'Dev Malhotra', 'Sameer Qureshi', 'Nikhil Rao',
      'Tejas Kulkarni', 'Imran Baig', 'Yash Thakur', 'Pranav Nair', 'Farhan Ali',
    ],
  },
  {
    name: 'Titans',
    short: 'TTN',
    color: '#F97316',
    players: [
      'Vikram Pillai', 'Aditya Menon', 'Zaid Hussain', 'Karthik Reddy', 'Manav Sethi', 'Ishaan Gill',
      'Rahul Dsouza', 'Naveen Babu', 'Aman Chauhan', 'Suresh Yadav', 'Bilal Sheikh',
    ],
  },
];

const FIRST_BOWLER_INDEX = 6;
const BOWLER_COUNT = 5;

// Role by position in the batting order.
function roleOf(index) {
  if (index === 5) return 'Wicketkeeper';
  if (index === 6) return 'All-rounder';
  return index < FIRST_BOWLER_INDEX ? 'Batter' : 'Bowler';
}

// Profile details shown on the team and player pages: age, batting hand,
// bowling style, and `before`: the player's matches, runs and wickets from
// earlier seasons. The players are made up, so these figures are too; they are
// a fixed starting point that this tournament's stored totals are added to.
// `bowls` is null for a wicketkeeper, who does not bowl.
// To change a player's details, edit the line here; nothing else needs to change.
const PROFILES = {
  // Royals
  'Arjun Varma': { age: 27, bats: 'Right-hand bat', bowls: 'Right-arm off break', before: { matches: 64, runs: 1842, wickets: 3 } },
  'Kabir Shetty': { age: 24, bats: 'Left-hand bat', bowls: 'Right-arm medium', before: { matches: 38, runs: 1015, wickets: 2 } },
  'Rohan Iyer': { age: 29, bats: 'Right-hand bat', bowls: 'Right-arm leg break', before: { matches: 81, runs: 2236, wickets: 9 } },
  'Dev Malhotra': { age: 36, bats: 'Right-hand bat', bowls: 'Right-arm medium', before: { matches: 142, runs: 3987, wickets: 14 } },
  'Sameer Qureshi': { age: 31, bats: 'Left-hand bat', bowls: 'Left-arm orthodox', before: { matches: 97, runs: 2410, wickets: 21 } },
  'Nikhil Rao': { age: 26, bats: 'Right-hand bat', bowls: null, before: { matches: 55, runs: 1128, wickets: 0 } },
  'Tejas Kulkarni': { age: 23, bats: 'Right-hand bat', bowls: 'Right-arm fast-medium', before: { matches: 29, runs: 486, wickets: 31 } },
  'Imran Baig': { age: 30, bats: 'Right-hand bat', bowls: 'Right-arm fast', before: { matches: 88, runs: 214, wickets: 103 } },
  'Yash Thakur': { age: 22, bats: 'Left-hand bat', bowls: 'Left-arm fast', before: { matches: 21, runs: 47, wickets: 26 } },
  'Pranav Nair': { age: 28, bats: 'Right-hand bat', bowls: 'Right-arm leg break', before: { matches: 70, runs: 163, wickets: 84 } },
  'Farhan Ali': { age: 25, bats: 'Right-hand bat', bowls: 'Right-arm off break', before: { matches: 46, runs: 98, wickets: 49 } },
  // Titans
  'Vikram Pillai': { age: 32, bats: 'Right-hand bat', bowls: 'Right-arm medium', before: { matches: 109, runs: 3051, wickets: 6 } },
  'Aditya Menon': { age: 35, bats: 'Left-hand bat', bowls: 'Right-arm off break', before: { matches: 131, runs: 3540, wickets: 17 } },
  'Zaid Hussain': { age: 26, bats: 'Right-hand bat', bowls: 'Right-arm leg break', before: { matches: 47, runs: 1203, wickets: 5 } },
  'Karthik Reddy': { age: 29, bats: 'Right-hand bat', bowls: 'Right-arm off break', before: { matches: 76, runs: 1968, wickets: 11 } },
  'Manav Sethi': { age: 27, bats: 'Left-hand bat', bowls: 'Left-arm orthodox', before: { matches: 58, runs: 1377, wickets: 19 } },
  'Ishaan Gill': { age: 31, bats: 'Right-hand bat', bowls: null, before: { matches: 92, runs: 1806, wickets: 0 } },
  'Rahul Dsouza': { age: 33, bats: 'Left-hand bat', bowls: 'Left-arm fast-medium', before: { matches: 104, runs: 1492, wickets: 96 } },
  'Naveen Babu': { age: 24, bats: 'Right-hand bat', bowls: 'Right-arm fast', before: { matches: 33, runs: 71, wickets: 41 } },
  'Aman Chauhan': { age: 30, bats: 'Right-hand bat', bowls: 'Right-arm fast-medium', before: { matches: 79, runs: 188, wickets: 92 } },
  'Suresh Yadav': { age: 34, bats: 'Right-hand bat', bowls: 'Right-arm off break', before: { matches: 118, runs: 305, wickets: 127 } },
  'Bilal Sheikh': { age: 21, bats: 'Left-hand bat', bowls: 'Left-arm wrist spin', before: { matches: 14, runs: 22, wickets: 18 } },
};

const NO_HISTORY = { matches: 0, runs: 0, wickets: 0 };

function profileOf(name) {
  return PROFILES[name] || { age: null, bats: null, bowls: null, before: NO_HISTORY };
}

const TOURNAMENT = { name: 'Krikbuzz Premier Cup', venue: 'Floodlight Oval, Hyderabad' };

// Upcoming fixtures shown on the home and matches pages. They are display-only:
// the one match that is actually played is the simulated `demo` match.
// `utcHour` 14 is 7:30 PM in India; 10 is 3:30 PM. `image` names a photo in
// client/public/mosaic.
const UPCOMING = [
  { id: 'match-12', label: 'Match 12', home: 'Sahyadri Hawks', away: 'Ganga Chargers', venue: 'Riverside Ground, Pune', daysAhead: 1, utcHour: 14, image: 'pitch-dusk' },
  { id: 'match-13', label: 'Match 13', home: 'Thar Scorpions', away: 'Nilgiri Stags', venue: 'Desert Bowl, Jodhpur', daysAhead: 2, utcHour: 10, image: 'spinner-grip' },
  { id: 'match-14', label: 'Match 14', home: 'Ganga Chargers', away: 'Royals', venue: 'Ghat End Stadium, Varanasi', daysAhead: 3, utcHour: 14, image: 'helmet-portrait' },
  { id: 'match-15', label: 'Match 15', home: 'Titans', away: 'Sahyadri Hawks', venue: 'Backwater Park, Kochi', daysAhead: 5, utcHour: 14, image: 'fast-bowler' },
];

module.exports = { TEAMS, FIRST_BOWLER_INDEX, BOWLER_COUNT, roleOf, profileOf, PROFILES, UPCOMING, TOURNAMENT };
