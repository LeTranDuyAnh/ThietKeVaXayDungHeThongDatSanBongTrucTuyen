const mongoose = require('mongoose');

const userVoucherSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      ref: 'User',
      required: true,
      trim: true,
      index: true
    },

    voucherId: {
      type: String,
      ref: 'Voucher',
      required: true,
      trim: true,
      index: true
    },

    isUsed: {
      type: Boolean,
      default: false,
      index: true
    },

    assignedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    collection: 'user_vouchers',
    versionKey: false,
    timestamps: true
  }
);

// Một khách hàng chỉ được lưu một voucher một lần
userVoucherSchema.index(
  {
    userId: 1,
    voucherId: 1
  },
  {
    unique: true
  }
);

module.exports =
  mongoose.models.UserVoucher ||
  mongoose.model('UserVoucher', userVoucherSchema);