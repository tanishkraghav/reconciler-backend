require('dotenv').config();
const express   = require('express');
const cors      = require('cors');
const connectDB = require('./config/db');

const app = express();
connectDB();

app.use(cors());
app.use(express.json());

// Health check
app.get('/', (req, res) => res.json({
  service: 'Reconciler API',
  version: '3.0.0',
  status: 'live',
  endpoints: {
    auth:         '/auth',
    transactions: '/transactions',
    tickets:      '/tickets',
    team:         '/team',
    admin:        '/admin',
  }
}));

// Routes
app.use('/auth',         require('./routes/auth'));
app.use('/transactions', require('./routes/transactions'));
app.use('/tickets',      require('./routes/tickets'));
app.use('/team',         require('./routes/team'));
app.use('/admin',        require('./routes/admin'));

// 404
app.use((req, res) => res.status(404).json({ message: 'Route not found' }));

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Internal server error' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Reconciler API v3 running on port ${PORT}`));
