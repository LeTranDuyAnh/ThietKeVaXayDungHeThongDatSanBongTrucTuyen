const mongoose = require('mongoose');

const subFieldSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },

    yardId: {
      type: String,
      required: true,
      trim: true
    },

    name: {
      type: String,
      required: true,
      trim: true
    },

    typeYardId: {
      type: String,
      default: '',
      trim: true
    },

    status: {
      type: String,
      enum: [
        'available',
        'active',
        'inactive',
        'maintenance'
      ],
      default: 'available'
    },

    createdAt: {
      type: Date,
      default: Date.now
    },

    updatedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    collection: 'sub_fields',
    versionKey: false
  }
);

// Index
subFieldSchema.index({ yardId: 1 });
subFieldSchema.index({ yardId: 1, name: 1 });
subFieldSchema.index({ typeYardId: 1 });

module.exports =
  mongoose.models.SubField ||
  mongoose.model('SubField', subFieldSchema);