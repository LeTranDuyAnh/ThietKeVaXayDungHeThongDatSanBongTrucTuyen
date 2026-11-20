const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true
    },

    thumbnail: {
      type: String,
      default: '',
      trim: true
    },

    summary: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500
    },

    content: {
      type: String,
      required: true,
      default: ''
    },

    author: {
      type: String,
      required: true,
      ref: 'User'
    },

    status: {
      type: String,
      enum: ['draft', 'published'],
      default: 'draft'
    },

    views: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    collection: 'posts',
    versionKey: false,
    timestamps: true
  }
);


// =====================================================
// INDEX
// =====================================================

postSchema.index({
  title: 'text',
  summary: 'text',
  content: 'text'
});

postSchema.index({
  author: 1,
  createdAt: -1
});

postSchema.index({
  status: 1,
  createdAt: -1
});


module.exports =
  mongoose.models.Post ||
  mongoose.model('Post', postSchema);