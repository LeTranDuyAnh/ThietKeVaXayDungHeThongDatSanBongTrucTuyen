const mongoose = require('mongoose');

const yardSchema = new mongoose.Schema(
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

    ownerId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },

    categoryId: {
      type: String,
      required: true,
      trim: true
    },

    areaId: {
      type: String,
      required: true,
      trim: true
    },

    location: {
      type: String,
      required: true,
      trim: true
    },

    priceMorning: {
      type: Number,
      default: 0,
      min: 0
    },

    priceEvening: {
      type: Number,
      default: 0,
      min: 0
    },

    openingTime: {
      type: String,
      required: true,
      trim: true,
      // default: '06:00'
      match: /^([01]\d|2[0-3]):([0-5]\d)$/
    },

    closingTime: {
      type: String,
      required: true,
      trim: true,
      // default: '23:00'
      match: /^(24:00|([01]\d|2[0-3]):[0-5]\d)$/
    },

    description: {
      type: String,
      default: '',
      trim: true
    },

    image: {
      type: String,
      default: ''
    },

    subImages: {
      type: [String],
      default: []
    },

    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5
    },

    reviewCount: {
      type: Number,
      default: 0,
      min: 0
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
    collection: 'yards',
    versionKey: false
  }
);

// Index
yardSchema.index({ ownerId: 1, createdAt: -1 });
yardSchema.index({ categoryId: 1 });
yardSchema.index({ areaId: 1 });
yardSchema.index({ status: 1 });

module.exports =
  mongoose.models.Yard ||
  mongoose.model('Yard', yardSchema);