const Transaction = require('../models/Transaction');

const reconcile = async (userId) => {
  // Reset all to pending
  await Transaction.updateMany({ user: userId }, { status: 'pending', matched_id: null });

  const bank     = await Transaction.find({ user: userId, source: 'bank' });
  const internal = await Transaction.find({ user: userId, source: 'internal' });

  const usedI = new Set(), usedB = new Set();
  const refSeen = {};
  const updates = [];

  // Pass 1 — exact reference match
  for (const b of bank) {
    if (!b.reference) continue;
    if (refSeen[b.reference]) {
      updates.push({ id: b._id, status: 'duplicate', matched_id: null });
      continue;
    }
    refSeen[b.reference] = b._id;
    for (const i of internal) {
      if (usedI.has(String(i._id))) continue;
      if (i.reference === b.reference && Math.abs(i.amount - b.amount) < 0.01) {
        updates.push({ id: b._id, status: 'matched', matched_id: i._id });
        updates.push({ id: i._id, status: 'matched', matched_id: b._id });
        usedI.add(String(i._id));
        usedB.add(String(b._id));
        break;
      }
    }
  }

  // Pass 2 — fuzzy amount + date (±2 days)
  for (const b of bank) {
    if (usedB.has(String(b._id))) continue;
    const bd = new Date(b.date);
    for (const i of internal) {
      if (usedI.has(String(i._id))) continue;
      const diff = Math.abs(new Date(i.date) - bd) / 86400000;
      if (Math.abs(i.amount - b.amount) < 0.01 && diff <= 2) {
        updates.push({ id: b._id, status: 'matched', matched_id: i._id });
        updates.push({ id: i._id, status: 'matched', matched_id: b._id });
        usedI.add(String(i._id));
        usedB.add(String(b._id));
        break;
      }
    }
  }

  // Apply updates
  for (const u of updates) {
    await Transaction.findByIdAndUpdate(u.id, { status: u.status, matched_id: u.matched_id });
  }

  // Pass 3 — flag remaining
  await Transaction.updateMany(
    { user: userId, status: 'pending', reference: { $ne: null } },
    { status: 'unmatched' }
  );
  await Transaction.updateMany(
    { user: userId, status: 'pending', reference: null },
    { status: 'exception' }
  );

  // Return summary
  const all = await Transaction.find({ user: userId });
  return {
    matched:    all.filter(t => t.status === 'matched').length,
    unmatched:  all.filter(t => t.status === 'unmatched').length,
    duplicates: all.filter(t => t.status === 'duplicate').length,
    exceptions: all.filter(t => t.status === 'exception').length,
    total:      all.length,
  };
};

module.exports = reconcile;
