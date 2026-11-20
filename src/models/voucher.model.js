const mongoose = require('mongoose');

const voucherSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
      trim: true
    },

    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },

    ownerId: {
      type: String,
      required: true,
      ref: 'User',
      trim: true,
      index: true
    },

    yardId: {
      type: String,
      required: true,
      ref: 'Yard',
      trim: true,
      index: true
    },

    discountValue: {
      type: Number,
      required: true,
      min: 0
    },

    quantity: {
      type: Number,
      required: true,
      min: 1
    },

    usedCount: {
      type: Number,
      default: 0,
      min: 0
    },

    startDate: {
      type: Date,
      required: true
    },

    endDate: {
      type: Date,
      required: true
    },

    status: {
      type: String,
      enum: ['active', 'expired', 'disabled'],
      default: 'active',
      index: true
    }
  },
  {
    collection: 'vouchers',
    versionKey: false,
    timestamps: true
  }
);

// Không cho usedCount vượt quantity
voucherSchema.pre('validate', function (next) {
  if (this.usedCount > this.quantity) {
    return next(
      new Error('Số lượt đã sử dụng không được vượt quá số lượng voucher.')
    );
  }

  if (this.endDate <= this.startDate) {
    return next(
      new Error('Ngày kết thúc voucher phải lớn hơn ngày bắt đầu.')
    );
  }

  next();
});

// A code may be reused in a separate validity window. The owner controller
// enforces that the same code cannot have overlapping active periods.
voucherSchema.index({ code: 1 });

module.exports =
  mongoose.models.Voucher ||
  mongoose.model('Voucher', voucherSchema);