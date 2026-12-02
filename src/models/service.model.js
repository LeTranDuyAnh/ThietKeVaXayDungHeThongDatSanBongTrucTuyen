const mongoose = require('mongoose');

const SERVICE_ID_REGEX = /^SRV\d{3,}$/;

function generateServiceId(number) {
  const num = Number(number);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error('Không thể tạo service _id vì số thứ tự không hợp lệ');
  }
  return `SRV${String(num).padStart(3, '0')}`;
}

const serviceSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: SERVICE_ID_REGEX
    },

    yardId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },

    name: {
      type: String,
      required: true,
      trim: true
    },

    unit: {
      type: String,
      default: 'lượt',
      trim: true
    },

    price: {
      type: Number,
      required: true,
      min: 0
    },

    description: {
      type: String,
      default: '',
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
    collection: 'services',
    timestamps: true,
    versionKey: false
  }
);

serviceSchema.pre('validate', async function (next) {
  try {
    if (this._id) {
      this._id = String(this._id).trim().toUpperCase();
      return next();
    }

    const ServiceModel = this.constructor;
    const lastService = await ServiceModel
      .findOne({ _id: /^SRV\d+$/ })
      .sort({ createdAt: -1 })
      .select({ _id: 1 })
      .lean();

    let nextNumber = 1;
    if (lastService?._id) {
      const match = String(lastService._id).match(/^SRV(\d+)$/);
      if (match) {
        nextNumber = Number(match[1]) + 1;
      }
    }

    this._id = generateServiceId(nextNumber);
    next();
  } catch (error) {
    next(error);
  }
});

serviceSchema.index({ yardId: 1, status: 1 });

module.exports =
  mongoose.models.Service ||
  mongoose.model('Service', serviceSchema);

module.exports.generateServiceId = generateServiceId;