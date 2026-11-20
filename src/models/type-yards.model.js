const mongoose = require('mongoose');

const typeYardSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },

    categoryId: {
      type: String,
      required: true 
    },

    name: {
      type: String,
      required: true,
      trim: true
    },

    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

typeYardSchema.index(
  { categoryId: 1, name: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  'TypeYard',
  typeYardSchema,
  'type_yards'
);