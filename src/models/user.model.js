const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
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

    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true
    },

    passwordHash: {
      type: String,
      required: true
    },

    phone: {
      type: String,
      required: true,
      trim: true
    },

    favoriteYards: {
      type: [String],
      default: []
    },

    role: {
      type: String,
      enum: ['customer', 'owner', 'admin'],
      default: 'customer',
      index: true
    },

    status: {
      type: String,
      enum: [
        'pending',
        'active',
        'blocked',
        'rejected'
      ],
      default: 'active',
      index: true
    },

    // Incremented to revoke every JWT issued before a logout or password change.
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0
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
    versionKey: false
  }
);

// Index hỗ trợ tìm kiếm
userSchema.index({
  role: 1,
  status: 1
});

module.exports = mongoose.model(
  'User',
  userSchema,
  'users'
);
