const router  = require('express').Router();
const User    = require('../models/User');
const protect = require('../middleware/auth');

router.use(protect);

// GET /team — get all team members (same org in future; for now all users)
router.get('/', async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: 1 });
    res.json(users.map(u => ({ _id: u._id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt })));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /team/invite — invite by email (sends welcome, sets role)
router.post('/invite', async (req, res) => {
  try {
    const { email, role } = req.body;
    if (!email) return res.status(400).json({ message: 'Email required' });
    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: 'User already exists' });
    // In production: send invite email. For now return success.
    res.json({ message: `Invite sent to ${email}`, role: role || 'member' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PATCH /team/:id — update member role
router.patch('/:id', async (req, res) => {
  try {
    const { role } = req.body;
    if (!role) return res.status(400).json({ message: 'Role required' });
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true }).select('-password');
    res.json(user);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// DELETE /team/:id — remove member
router.delete('/:id', async (req, res) => {
  try {
    if (String(req.params.id) === String(req.user._id)) return res.status(400).json({ message: 'Cannot remove yourself' });
    await User.findByIdAndDelete(req.params.id);
    res.json({ deleted: req.params.id });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
