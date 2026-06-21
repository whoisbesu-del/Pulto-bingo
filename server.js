require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { Client, Round, Adjustment } = require('./models/models');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Simple shared-secret auth — set ADMIN_KEY in Render env vars,
// and the same value in the app's settings so only your machines can push/pull.
function requireKey(req, res, next) {
  const key = req.header('x-admin-key');
  if (!key || key !== process.env.ADMIN_KEY) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.error('MongoDB connection error:', err));

app.get('/', (req, res) => res.json({ ok: true, service: 'pulto-bingo-backend' }));

// ── PUSH: called by the offline app whenever it detects internet ──
// Body: { deviceId, clients: [{id,user,name,points,roundsPlayed,totalHouseEarnings}], rounds: [{...}] }
app.post('/api/sync/push', requireKey, async (req, res) => {
  try {
    const { deviceId, clients = [], rounds = [] } = req.body;

    for (const c of clients) {
      await Client.findOneAndUpdate(
        { clientId: c.id },
        {
          clientId: c.id,
          user: c.user,
          name: c.name,
          points: c.points,
          roundsPlayed: c.roundsPlayed || 0,
          totalHouseEarnings: c.totalHouseEarnings || 0,
          lastSyncedAt: new Date(),
          lastSyncedFrom: deviceId || 'unknown'
        },
        { upsert: true, new: true }
      );
    }

    let roundsInserted = 0;
    for (const r of rounds) {
      try {
        await Round.create({
          roundLocalId: r.roundLocalId,
          clientId: r.clientId,
          clientName: r.clientName,
          betAmount: r.betAmount,
          houseCommission: r.houseCommission,
          winnerCartela: r.winnerCartela,
          playedAt: r.playedAt ? new Date(r.playedAt) : new Date(),
          raw: r
        });
        roundsInserted++;
      } catch (e) {
        // duplicate roundLocalId = already synced, skip silently
        if (e.code !== 11000) console.error('round insert error', e.message);
      }
    }

    res.json({ ok: true, clientsSynced: clients.length, roundsInserted });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'sync failed' });
  }
});

// ── PULL: admin dashboard / any device asking "what's the latest known state" ──
app.get('/api/clients', requireKey, async (req, res) => {
  const clients = await Client.find().sort({ updatedAt: -1 });
  res.json(clients);
});

app.get('/api/clients/:clientId/rounds', requireKey, async (req, res) => {
  const rounds = await Round.find({ clientId: req.params.clientId }).sort({ playedAt: -1 }).limit(200);
  res.json(rounds);
});

// ── Admin adds points to a client remotely (e.g. from phone while client is offline) ──
// Creates a pending adjustment. The client's machine pulls and applies it next time it's online.
app.post('/api/clients/:clientId/add-points', requireKey, async (req, res) => {
  const { points, note } = req.body;
  if (typeof points !== 'number') return res.status(400).json({ error: 'points must be a number' });
  await Client.findOneAndUpdate(
    { clientId: req.params.clientId },
    { $inc: { points } }
  );
  const adj = await Adjustment.create({ clientId: req.params.clientId, points, note: note || 'Remote top-up' });
  res.json({ ok: true, adjustment: adj });
});

// ── PULL: offline app asks "any points added for me remotely while I was offline?" ──
app.get('/api/clients/:clientId/pending-adjustments', requireKey, async (req, res) => {
  const pending = await Adjustment.find({ clientId: req.params.clientId, applied: false });
  res.json(pending);
});

app.post('/api/adjustments/:id/ack', requireKey, async (req, res) => {
  await Adjustment.findByIdAndUpdate(req.params.id, { applied: true });
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
