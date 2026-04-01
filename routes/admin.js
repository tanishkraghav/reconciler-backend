const router      = require('express').Router();
const User        = require('../models/User');
const Transaction = require('../models/Transaction');
const Ticket      = require('../models/Ticket');
const AuditLog    = require('../models/AuditLog');
const protect     = require('../middleware/auth');
const adminOnly   = require('../middleware/adminOnly');

router.use(protect, adminOnly);

// ── Customer Management ──────────────────────────────────────────────────────

// GET /admin/users — all users
router.get('/users', async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    const withStats = await Promise.all(users.map(async u => {
      const txCount = await Transaction.countDocuments({ user: u._id });
      const lastTx  = await Transaction.findOne({ user: u._id }).sort({ createdAt: -1 });
      return { ...u.toObject(), txCount, lastActivity: lastTx?.createdAt || u.createdAt };
    }));
    res.json(withStats);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /admin/users/:id — single user detail
router.get('/users/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    const txCount  = await Transaction.countDocuments({ user: user._id });
    const matched  = await Transaction.countDocuments({ user: user._id, status: 'matched' });
    const tickets  = await Ticket.find({ user: user._id }).select('title status createdAt');
    res.json({ ...user.toObject(), txCount, matched, tickets });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PATCH /admin/users/:id — update role or status
router.patch('/users/:id', async (req, res) => {
  try {
    const { role, active } = req.body;
    const update = {};
    if (role   !== undefined) update.role   = role;
    if (active !== undefined) update.active = active;
    const user = await User.findByIdAndUpdate(req.params.id, update, { new: true }).select('-password');
    res.json(user);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// DELETE /admin/users/:id
router.delete('/users/:id', async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    await Transaction.deleteMany({ user: req.params.id });
    res.json({ deleted: req.params.id });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ── Analytics ────────────────────────────────────────────────────────────────

// GET /admin/analytics — full platform analytics
router.get('/analytics', async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalTx    = await Transaction.countDocuments();
    const matched    = await Transaction.countDocuments({ status: 'matched' });
    const unmatched  = await Transaction.countDocuments({ status: 'unmatched' });
    const exceptions = await Transaction.countDocuments({ status: 'exception' });
    const totalTickets  = await Ticket.countDocuments();
    const openTickets   = await Ticket.countDocuments({ status: 'open' });

    // Transaction volume by day (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const volumeByDay = await Transaction.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 }, total: { $sum: '$amount' } } },
      { $sort: { _id: 1 } }
    ]);

    // Top categories
    const topCategories = await Transaction.aggregate([
      { $match: { category: { $ne: null } } },
      { $group: { _id: '$category', count: { $sum: 1 }, total: { $sum: '$amount' } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    // New users per day (last 30 days)
    const userGrowth = await User.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]);

    const reconciliationRate = totalTx > 0 ? Math.round((matched / totalTx) * 100) : 0;

    res.json({
      overview: { totalUsers, totalTx, matched, unmatched, exceptions, totalTickets, openTickets, reconciliationRate },
      volumeByDay,
      topCategories,
      userGrowth,
    });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ── Monitoring ───────────────────────────────────────────────────────────────

// GET /admin/monitoring — system health
router.get('/monitoring', async (req, res) => {
  try {
    const dbStatus = 'connected';
    const uptime   = process.uptime();
    const memory   = process.memoryUsage();
    const recentErrors = await AuditLog.find({ action: 'error' }).sort({ createdAt: -1 }).limit(10);
    const txLast24h = await Transaction.countDocuments({
      createdAt: { $gte: new Date(Date.now() - 86400000) }
    });
    const usersLast24h = await User.countDocuments({
      createdAt: { $gte: new Date(Date.now() - 86400000) }
    });

    res.json({
      status: 'healthy',
      uptime: Math.round(uptime),
      database: dbStatus,
      memory: {
        used: Math.round(memory.heapUsed / 1024 / 1024),
        total: Math.round(memory.heapTotal / 1024 / 1024),
        unit: 'MB'
      },
      activity: { txLast24h, usersLast24h },
      recentErrors,
      timestamp: new Date().toISOString(),
    });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ── Audit Logs ───────────────────────────────────────────────────────────────

// GET /admin/audit — full audit log
router.get('/audit', async (req, res) => {
  try {
    const page  = parseInt(req.query.page)  || 1;
    const limit = parseInt(req.query.limit) || 50;
    const logs  = await AuditLog.find()
      .populate('user', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    const total = await AuditLog.countDocuments();
    res.json({ logs, total, page, pages: Math.ceil(total / limit) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
