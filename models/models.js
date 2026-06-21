const mongoose = require('mongoose');

const ClientSchema = new mongoose.Schema({
  clientId: { type: String, required: true, unique: true }, // same id as in local DB.clients[].id
  user: String,
  name: String,
  points: { type: Number, default: 0 },
  roundsPlayed: { type: Number, default: 0 },
  totalHouseEarnings: { type: Number, default: 0 }, // Birr earned by the house from this client
  lastSyncedAt: { type: Date, default: Date.now },
  lastSyncedFrom: String // which machine/device pushed this
}, { timestamps: true });

const RoundSchema = new mongoose.Schema({
  roundLocalId: { type: String, required: true, unique: true }, // dedupe key, generated locally
  clientId: String,
  clientName: String,
  betAmount: Number,
  houseCommission: Number,
  winnerCartela: String,
  playedAt: Date,
  raw: mongoose.Schema.Types.Mixed // full original round-log entry, for reference
}, { timestamps: true });

// Remote point top-ups added from the admin dashboard (e.g. from your phone)
// while the client's machine was offline. The offline app pulls and applies these,
// then acknowledges them.
const AdjustmentSchema = new mongoose.Schema({
  clientId: { type: String, required: true },
  points: { type: Number, required: true },
  note: String,
  applied: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = {
  Client: mongoose.model('Client', ClientSchema),
  Round: mongoose.model('Round', RoundSchema),
  Adjustment: mongoose.model('Adjustment', AdjustmentSchema)
};
