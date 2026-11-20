const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  senderId: { type: String, required: true },
  senderRole: { type: String, enum: ['customer', 'owner'], required: true },
  senderName: { type: String, required: true },
  content: { type: String, required: true, trim: true, maxlength: 2000 },
  createdAt: { type: Date, default: Date.now }
}, { _id: true });

const conversationSchema = new mongoose.Schema({
  yardId: { type: String, required: true, index: true },
  ownerId: { type: String, required: true, index: true },
  customerId: { type: String, required: true, index: true },
  messages: { type: [messageSchema], default: [] },
  lastMessageAt: { type: Date, default: Date.now, index: true },
  lastSenderRole: { type: String, enum: ['customer', 'owner'], default: 'customer' },
  ownerReadAt: { type: Date, default: null },
  customerReadAt: { type: Date, default: null }
}, { versionKey: false });

conversationSchema.index({ yardId: 1, customerId: 1 }, { unique: true });
conversationSchema.index({ ownerId: 1, lastMessageAt: -1 });

module.exports = mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema, 'conversations');