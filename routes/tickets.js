const router  = require('express').Router();
const Ticket  = require('../models/Ticket');
const protect = require('../middleware/auth');

router.use(protect);

// GET /tickets — list user's tickets (admin sees all)
router.get('/', async (req, res) => {
  try {
    const filter = req.user.role === 'admin' ? {} : { user: req.user._id };
    const tickets = await Ticket.find(filter)
      .populate('user', 'name email')
      .populate('assignedTo', 'name email')
      .sort({ createdAt: -1 });
    res.json(tickets);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /tickets — create ticket
router.post('/', async (req, res) => {
  try {
    const { title, description, priority, category } = req.body;
    if (!title || !description) return res.status(400).json({ message: 'Title and description required' });
    const ticket = await Ticket.create({ user: req.user._id, title, description, priority, category });
    res.status(201).json(ticket);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /tickets/:id
router.get('/:id', async (req, res) => {
  try {
    const ticket = await Ticket.findById(req.params.id)
      .populate('user', 'name email')
      .populate('assignedTo', 'name email')
      .populate('comments.user', 'name email');
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    res.json(ticket);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PATCH /tickets/:id — update status/priority/assignee (admin) or add comment
router.patch('/:id', async (req, res) => {
  try {
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });

    const { status, priority, assignedTo, comment } = req.body;

    if (req.user.role === 'admin') {
      if (status)     ticket.status     = status;
      if (priority)   ticket.priority   = priority;
      if (assignedTo) ticket.assignedTo = assignedTo;
    }

    if (comment) {
      ticket.comments.push({ user: req.user._id, message: comment });
    }

    await ticket.save();
    res.json(ticket);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// DELETE /tickets/:id (admin only)
router.delete('/:id', async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin only' });
    await Ticket.findByIdAndDelete(req.params.id);
    res.json({ deleted: req.params.id });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
