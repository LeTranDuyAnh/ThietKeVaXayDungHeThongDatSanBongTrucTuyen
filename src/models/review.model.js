const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
      trim: true
    },

    /*
     * Booking ID
     *
     * Ví dụ:
     * BK001
     *
     * Đây là Booking._id
     */
    bookingId: {
      type: String,
      required: true,
      ref: 'Booking',
      trim: true
    },

    /*
     * Booking Code
     *
     * Ví dụ:
     * BKC00001
     *
     * Dùng để đồng bộ với:
     * - customer-bookings.pug
     * - payment
     * - lịch sử đặt sân
     * - hiển thị mã booking
     */
    bookingCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^BKC\d{5}$/
    },

    /*
     * Customer ID
     *
     * Ví dụ:
     * KH001
     *
     * Lấy từ JWT ở backend.
     */
    customerId: {
      type: String,
      required: true,
      ref: 'User',
      index: true,
      trim: true
    },

    /*
     * Yard ID
     *
     * Ví dụ:
     * SAN006
     */
    yardId: {
      type: String,
      required: true,
      ref: 'Yard',
      index: true,
      trim: true
    },

    /*
     * Rating:
     * 1 -> 5
     */
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5
    },

    /*
     * Nội dung đánh giá
     */
    comment: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: ''
    },

    /*
     * Trạng thái review
     *
     * visible: đang hiển thị
     * hidden: bị ẩn
     */
    status: {
      type: String,
      enum: ['visible', 'hidden'],
      default: 'visible',
      index: true
    }
  },
  {
    collection: 'reviews',
    versionKey: false,
    timestamps: true
  }
);

/* ==========================================================
 * INDEX
 * ========================================================== */

/*
 * Một booking chỉ được đánh giá một lần.
 */
reviewSchema.index(
  {
    bookingId: 1
  },
  {
    unique: true
  }
);

/*
 * Review theo sân.
 */
reviewSchema.index({
  yardId: 1,
  status: 1,
  createdAt: -1
});

/*
 * Review theo customer.
 */
reviewSchema.index({
  customerId: 1,
  createdAt: -1
});

/*
 * Tìm review theo bookingCode.
 */
reviewSchema.index({
  bookingCode: 1
});

module.exports = mongoose.model(
  'Review',
  reviewSchema
);