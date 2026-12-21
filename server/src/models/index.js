// All MongoDB collections in one file.
const mongoose = require('mongoose');

const { Schema } = mongoose;

// --- users ---
const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
}, { timestamps: true });

// --- matches ---
// _id is a readable string such as "demo".
// The demo match loops forever; each run through is a "cycle".
const matchSchema = new Schema({
  _id: String,
  title: { type: String, required: true },
  teams: [String],
  cycle: { type: Number, default: 0 },
  cycleStartSeq: { type: Number, default: 1 }, // seq of the first ball of this cycle
  summaries: [{ _id: false, cycle: Number, innings: Number, text: String, highlights: [String], source: String }],
  // Matches won by each side over every run of this match (head to head).
  record: { home: { type: Number, default: 0 }, away: { type: Number, default: 0 }, ties: { type: Number, default: 0 } },
  // The last few finished runs of this match, for the "Completed" row.
  history: [{
    _id: false,
    cycle: Number,
    result: String,
    first: { team: String, runs: Number, wickets: Number, overs: String },
    second: { team: String, runs: Number, wickets: Number, overs: String },
    endedAt: Date,
  }],
}, { timestamps: true });

// --- balls ---
// One document per delivery. `seq` only ever goes up within a match, across
// cycles, and (matchId, seq) is unique. That index is what makes
// "give me every ball after seq N" a fast range scan.
const ballSchema = new Schema({
  matchId: { type: String, required: true },
  seq: { type: Number, required: true },
  cycle: { type: Number, required: true },
  innings: Number,
  over: Number, // 1-based
  ball: Number, // legal ball number within the over, 1-6
  battingTeam: String,
  bowlingTeam: String,
  batter: String,
  nonStriker: String,
  bowler: String,
  runs: Number, // off the bat
  extras: Number,
  extraType: { type: String, default: null }, // wide | noball | bye | legbye | null
  legal: Boolean,
  wicket: Boolean,
  wicketKind: { type: String, default: null },
  dismissed: { type: String, default: null },
  angle: { type: Number, default: null }, // shot direction in degrees, for the field view
  winChance: { type: Number, default: null }, // % chance the batting side wins, after this ball
  projected: { type: Number, default: null }, // projected total of this innings, after this ball
  score: { runs: Number, wickets: Number, legalBalls: Number, overs: String, runRate: Number, target: Number },
  overEnd: Boolean,
  inningsEnd: Boolean,
  matchEnd: Boolean,
  result: { type: String, default: null },
  commentary: String,
  commentarySource: { type: String, enum: ['template', 'ai', 'admin'], default: 'template' },
  ts: Number, // server time in ms when the ball was created
}, { versionKey: false });
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

// --- player careers ---
// Running totals for each player across every finished match. Updated once,
// when a match ends, from that match's balls. _id is the player's name.
const careerSchema = new Schema({
  _id: String,
  team: String,
  matches: { type: Number, default: 0 },
  runs: { type: Number, default: 0 },
  ballsFaced: { type: Number, default: 0 },
  fours: { type: Number, default: 0 },
  sixes: { type: Number, default: 0 },
  outs: { type: Number, default: 0 },
  highScore: { type: Number, default: 0 },
  ballsBowled: { type: Number, default: 0 },
  runsConceded: { type: Number, default: 0 },
  wickets: { type: Number, default: 0 },
}, { versionKey: false });

// --- predictions ---
// The unique index is the real guard against double predictions: even two
// requests arriving at the same instant cannot both insert.
const predictionSchema = new Schema({
  matchId: { type: String, required: true },
  cycle: { type: Number, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  userName: String,
  innings: Number,
  over: Number,
  bucket: { type: String, enum: ['0-5', '6-10', '11+'] },
  status: { type: String, enum: ['open', 'scored', 'void'], default: 'open' },
  actualRuns: { type: Number, default: null },
  points: { type: Number, default: 0 },
}, { timestamps: true });
predictionSchema.index({ matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, status: 1 });

// --- chat ---
const chatSchema = new Schema({
  matchId: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  userName: String,
  text: String,
  flagged: { type: Boolean, default: false }, // true = blocked by moderation, never shown to fans
  flaggedBy: { type: String, default: null }, // 'wordlist' or 'ai'
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 }, // auto-delete after 7 days
}, { versionKey: false });
chatSchema.index({ matchId: 1, createdAt: -1 });

module.exports = {
  User: mongoose.model('User', userSchema),
  Match: mongoose.model('Match', matchSchema),
  Ball: mongoose.model('Ball', ballSchema),
  Prediction: mongoose.model('Prediction', predictionSchema),
  ChatMessage: mongoose.model('ChatMessage', chatSchema),
  PlayerCareer: mongoose.model('PlayerCareer', careerSchema),
};
