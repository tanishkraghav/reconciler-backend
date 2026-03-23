const router  = require('express').Router();
const multer  = require('multer');
const { parse } = require('csv-parse/sync');
const Transaction = require('../models/Transaction');
const protect = require('../middleware/auth');
const reconcileEngine = require('../config/reconcile');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// All routes protected
router.use(protect);

// GET /transactions
router.get('/', async (req, res) => {
  try {
    const filter = { user: req.user._id };
    if (req.query.source) filter.source = req.query.source;
    if (req.query.status) filter.status = req.query.status;
    const txs = await Transaction.find(filter).sort({ date: 1 });
    res.json(txs);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /transactions
router.post('/', async (req, res) => {
  try {
    const { date, description, amount, currency, reference, source, category, note } = req.body;
    if (!date || !description || amount === undefined || !source)
      return res.status(400).json({ message: 'date, description, amount and source are required' });
    const tx = await Transaction.create({ user: req.user._id, date, description, amount, currency, reference, source, category, note });
    res.status(201).json(tx);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// DELETE /transactions/:id
router.delete('/:id', async (req, res) => {
  try {
    const tx = await Transaction.findOne({ _id: req.params.id, user: req.user._id });
    if (!tx) return res.status(404).json({ message: 'Transaction not found' });
    await tx.deleteOne();
    res.json({ deleted: req.params.id });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /transactions/import — CSV upload
router.post('/import', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const { source } = req.body;
    if (!source) return res.status(400).json({ message: 'source (bank|internal) is required' });

    const rows = parse(req.file.buffer, { columns: true, skip_empty_lines: true, trim: true });
    const docs = rows.map(r => ({
      user: req.user._id,
      date: r.date,
      description: r.description,
      amount: parseFloat(r.amount),
      currency: r.currency || 'INR',
      reference: r.reference || null,
      source,
      category: r.category || null,
    }));

    await Transaction.insertMany(docs);
    res.json({ imported: docs.length, source });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /reconcile
router.post('/reconcile', async (req, res) => {
  try {
    const summary = await reconcileEngine(req.user._id);
    res.json(summary);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /transactions/ledger
router.get('/ledger', async (req, res) => {
  try {
    const source = req.query.source || 'bank';
    const txs = await Transaction.find({ user: req.user._id, source }).sort({ date: 1 });
    let balance = 0;
    const ledger = txs.map(t => {
      balance += t.amount;
      return {
        id: t._id,
        date: t.date,
        description: t.description,
        category: t.category,
        reference: t.reference,
        debit:   t.amount < 0 ? Math.abs(t.amount) : null,
        credit:  t.amount > 0 ? t.amount : null,
        balance: Math.round(balance * 100) / 100,
        status:  t.status,
        matched_id: t.matched_id,
      };
    });
    res.json(ledger);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /transactions/summary
router.get('/summary', async (req, res) => {
  try {
    const all = await Transaction.find({ user: req.user._id });
    const bankBal = all.filter(t => t.source === 'bank').reduce((a, t) => a + t.amount, 0);
    const intBal  = all.filter(t => t.source === 'internal').reduce((a, t) => a + t.amount, 0);
    const byStatus = {};
    ['pending','matched','unmatched','exception','duplicate'].forEach(s => {
      byStatus[s] = all.filter(t => t.status === s).length;
    });
    const byCategory = {};
    all.forEach(t => {
      if (!t.category) return;
      if (!byCategory[t.category]) byCategory[t.category] = { count: 0, total: 0 };
      byCategory[t.category].count++;
      byCategory[t.category].total = Math.round((byCategory[t.category].total + t.amount) * 100) / 100;
    });
    res.json({ total: all.length, bank_balance: Math.round(bankBal * 100) / 100,
      internal_balance: Math.round(intBal * 100) / 100,
      variance: Math.round((bankBal - intBal) * 100) / 100,
      by_status: byStatus, by_category: byCategory });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
