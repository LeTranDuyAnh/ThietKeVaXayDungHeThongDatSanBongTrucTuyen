const mongoose = require('mongoose');

const fieldBlockSchema = new mongoose.Schema({
  yardId: { type: String, required: true, trim: true },
  subFieldId: { type: String, required: true, trim: true },
  date: { type: String, required: true, trim: true, match: /^\d{2}\/\d{2}\/\d{4}$/ },
  slot: { type: String, required: true, trim: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  reason: { type: String, required: true, trim: true, maxlength: 200 },
  ownerId: { type: String, required: true, trim: true },
  createdAt: { type: Date, default: Date.now }
}, { collection: 'field_blocks', versionKey: false });

fieldBlockSchema.index({ yardId: 1, subFieldId: 1, date: 1, slot: 1 }, { unique: true });
fieldBlockSchema.index({ ownerId: 1, date: 1 });

module.exports = mongoose.models.FieldBlock || mongoose.model('FieldBlock', fieldBlockSchema);