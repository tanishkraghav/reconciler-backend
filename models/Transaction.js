const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  date:        { type: String, required: true },
  description: { type: String, required: true },
  amount:      { type: Number, required: true },
  currency:    { type: String, default: 'INR' },
  reference:   { type: String, default: null },
  source:      { type: String, enum: ['bank', 'internal'], required: true },
  category:    { type: String, default: null },
  note:        { type: String, default: null },
  status:      { type: String, enum: ['pending', 'matched', 'unmatched', 'exception', 'duplicate'], default: 'pending' },
  matched_id:  { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null },
}, { timestamps: true });

module.exports = mongoose.model('Transaction', transactionSchema);
