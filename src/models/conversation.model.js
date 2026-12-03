const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  kind: { type: String, enum: ['evidence', 'qr'], required: true },
  url: { type: String, required: true, trim: true },
  name: { type: String, default: '', trim: true }
}, { _id: false });

const messageSchema = new mongoose.Schema({
  senderId: { type: String, required: true },
  senderRole: { type: String, enum: ['customer', 'owner'], required: true },
  senderName: { type: String, required: true },
  requestType: {
    type: String,
    enum: ['chat', 'reminder', 'refund_claim'],
    default: 'chat'
  },
  claimCategory: { type: String, default: '', trim: true },
  bookingId: { type: String, default: '' },
  bookingCode: { type: String, default: '' },
  content: { type: String, required: true, trim: true, maxlength: 2000 },
  attachments: { type: [attachmentSchema], default: [] },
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

module.exports =
  mongoose.models.Conversation ||
  mongoose.model('Conversation', conversationSchema, 'conversations');