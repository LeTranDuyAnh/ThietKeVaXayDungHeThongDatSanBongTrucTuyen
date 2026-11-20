const mongoose = require('mongoose');

const ownerCategorySchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },

    ownerId: {
      type: String,
      required: true,
      index: true
    },

    categoryId: {
      type: String,
      required: true,
      index: true
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);



ownerCategorySchema.index(
  {
    ownerId: 1,
    categoryId: 1
  },
  {
    unique: true
  }
);

module.exports = mongoose.model(
  'OwnerCategory',
  ownerCategorySchema,
  'owner_categories'
);
