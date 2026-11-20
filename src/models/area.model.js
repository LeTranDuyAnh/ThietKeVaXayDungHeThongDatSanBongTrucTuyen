const mongoose = require('mongoose');

const areaSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },

    city: {
      type: String,
      required: true,
      trim: true
    }
  },
  {
    collection: 'areas',
    versionKey: false
  }
);

module.exports =
  mongoose.models.Area ||
  mongoose.model(
    'Area',
    areaSchema
  );