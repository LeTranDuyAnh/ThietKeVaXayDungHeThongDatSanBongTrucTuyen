const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema(
  {
    _id: {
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
      default: 'active'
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
    collection: 'categories',
    versionKey: false
  }
);

module.exports =
  mongoose.models.Category ||
  mongoose.model(
    'Category',
    categorySchema
  );