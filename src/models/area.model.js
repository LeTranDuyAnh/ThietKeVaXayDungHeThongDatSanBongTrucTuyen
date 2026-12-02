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
    },
    ward: {
      type: String,
      trim: true,
      default: ''
    },
    group: {
      type: String,
      trim: true,
      default: ''
    },
    // Tùy chọn: các từ khóa phụ (tên đường, khu vực lân cận, viết tắt...) để tìm rộng hơn
    tags: {
      type: [String],
      default: []
    }
  },
  {
    collection: 'areas',
    versionKey: false
  }
);

areaSchema.index({ city: 1, ward: 1, group: 1 });

module.exports =
  mongoose.models.Area ||
  mongoose.model('Area', areaSchema);