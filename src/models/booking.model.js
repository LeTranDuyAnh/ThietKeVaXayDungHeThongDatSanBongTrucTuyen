const mongoose = require('mongoose');

const BOOKING_STATUS = {
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
};

const PAYMENT_STATUS = {
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
};

// ============================================================
// PAYMENT SCHEMA
// ============================================================

const paymentSchema = new mongoose.Schema(
  {
    method: {
      type: String,
      enum: [
        'cash',
        'bank_transfer'
      ],
      default: null
    },

    status: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.HOLDING
    },

    transactionId: {
      type: String,
      default: null,
      trim: true
    },

    transferContent: {
      type: String,
      default: null,
      trim: true
    },

    amount: {
      type: Number,
      default: null,
      min: 0
    },

    billImage: {
      type: String,
      default: null,
      trim: true
    },

    proofImage: {
      type: String,
      default: null,
      trim: true
    },

    paidAt: {
      type: Date,
      default: null
    }
  },
  {
    _id: false
  }
);

// ============================================================
// BOOKING SERVICE ITEM SCHEMA
// ============================================================

const bookingServiceItemSchema = new mongoose.Schema(
  {
    serviceId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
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

    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Số lượng dịch vụ phải là số nguyên lớn hơn 0'
      }
    },

    lineTotal: {
      type: Number,
      required: true,
      min: 0
    }
  },
  {
    _id: false
  }
);

// ============================================================
// DATE HELPERS
// ============================================================

function isValidDateDMY(value) {
  if (typeof value !== 'string') {
    return false;
  }

  const match = value.match(
    /^(\d{2})\/(\d{2})\/(\d{4})$/
  );

  if (!match) {
    return false;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year)
  ) {
    return false;
  }

  if (month < 1 || month > 12) {
    return false;
  }

  if (day < 1 || day > 31) {
    return false;
  }

  const date = new Date(
    year,
    month - 1,
    day
  );

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

// ============================================================
// BOOKING ID
// ============================================================
//
// BK001
// BK002
// BK003
// ...
//
// _id chính là ID booking.
//
// KHÔNG dùng bookingCode làm _id.
//
// ============================================================

function generateBookingId(number) {
  const numericValue = Number(number);

  if (
    !Number.isInteger(numericValue) ||
    numericValue <= 0
  ) {
    throw new Error(
      'Không thể tạo booking _id vì số thứ tự không hợp lệ'
    );
  }

  return `BK${String(numericValue).padStart(3, '0')}`;
}

// ============================================================
// BOOKING CODE
// ============================================================
//
// BKC00001
// BKC00002
// BKC00003
// ...
//
// bookingCode độc lập với _id.
//
// ============================================================

function generateBookingCode(number) {
  const numericValue = Number(number);

  if (
    !Number.isInteger(numericValue) ||
    numericValue <= 0
  ) {
    throw new Error(
      'Không thể tạo bookingCode vì số thứ tự không hợp lệ'
    );
  }

  return `BKC${String(numericValue).padStart(5, '0')}`;
}

// ============================================================
// VALIDATE BOOKING ID
// ============================================================

function isValidBookingId(value) {
  return /^BK\d{3,}$/.test(
    String(value || '')
      .trim()
      .toUpperCase()
  );
}

// ============================================================
// VALIDATE BOOKING CODE
// ============================================================

function isValidBookingCode(value) {
  return /^BKC\d{5}$/.test(
    String(value || '')
      .trim()
      .toUpperCase()
  );
}

// ============================================================
// CUSTOMER ID
// ============================================================
//
// Ví dụ:
//
// KH001
// KH002
// KH003
//
// Dùng để xác định booking có thuộc user đang đăng nhập
// hay không.
//
// ============================================================

function isValidCustomerId(value) {
  return /^KH\d{3,}$/.test(
    String(value || '')
      .trim()
      .toUpperCase()
  );
}

// ============================================================
// BOOKING SCHEMA
// ============================================================

const bookingSchema = new mongoose.Schema(
  {

    _id: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^BK\d{3,}$/
    },

    bookingCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      match: /^BKC\d{5}$/
    },

    yard: {
      type: String,
      required: true,
      trim: true
    },

    subFieldId: {
      type: String,
      required: true,
      trim: true
    },

    subFieldName: {
      type: String,
      required: true,
      trim: true
    },

    categoryId: {
      type: String,
      default: null,
      trim: true
    },

    categoryName: {
      type: String,
      default: null,
      trim: true
    },

    // ========================================================
    // TYPE YARD
    // ========================================================

    typeYardId: {
      type: String,
      default: null,
      trim: true
    },

    typeYardName: {
      type: String,
      default: null,
      trim: true
    },

    // ========================================================
    // CUSTOMER
    // ========================================================
    //
    // Ví dụ:
    //
    // customer: KH001
    //
    // Dùng để xác định booking có thuộc user đang đăng nhập
    // hay không.
    //
    // ========================================================

    customer: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^KH\d{3,}$/
    },

    // ========================================================
    // BOOKING DATE
    // ========================================================

    date: {
      type: String,
      required: true,
      trim: true,

      validate: {
        validator: isValidDateDMY,
        message:
          'Ngày đặt sân phải có định dạng DD/MM/YYYY và là ngày hợp lệ'
      }
    },

    // ========================================================
    // START TIME
    // ========================================================

    startTime: {
      type: String,
      required: true,
      trim: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/
    },

    // ========================================================
    // END TIME
    // ========================================================

    endTime: {
      type: String,
      required: true,
      trim: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/
    },

    // ========================================================
    // SLOTS
    // ========================================================

    slots: {
      type: [String],
      required: true,

      validate: {
        validator: function (value) {
          return (
            Array.isArray(value) &&
            value.length > 0 &&
            value.every((slot) =>
              /^([01]\d|2[0-3]):[0-5]\d$/.test(
                String(slot)
              )
            )
          );
        },

        message:
          'Danh sách khung giờ đặt sân không hợp lệ'
      }
    },

    // ========================================================
    // ADDITIONAL SERVICES
    // ========================================================

    services: {
      type: [bookingServiceItemSchema],
      default: []
    },

    yardSubtotal: {
      type: Number,
      default: 0,
      min: 0
    },

    servicesTotal: {
      type: Number,
      default: 0,
      min: 0
    },

    // ========================================================
    // SUBTOTAL
    // ========================================================

    subtotal: {
      type: Number,
      required: true,
      min: 0
    },

    // ========================================================
    // DISCOUNT
    // ========================================================

    discountAmount: {
      type: Number,
      default: 0,
      min: 0
    },

    // ========================================================
    // TOTAL PRICE
    // ========================================================

    totalPrice: {
      type: Number,
      required: true,
      min: 0
    },

    // ========================================================
    // BOOKING STATUS
    // ========================================================

    status: {
      type: String,
      enum: Object.values(BOOKING_STATUS),
      default: BOOKING_STATUS.HOLDING,
      index: true
    },

    // ========================================================
    // HOLDING EXPIRATION
    // ========================================================

    expiresAt: {
      type: Date,
      default: null,
      index: true
    },

    // ========================================================
    // PAYMENT
    // ========================================================

    payment: {
      type: paymentSchema,

      default: () => ({
        status: PAYMENT_STATUS.HOLDING
      })
    },

    // ========================================================
    // VOUCHER
    // ========================================================

    voucher: {
      type: String,
      default: null,
      trim: true
    },

    // ========================================================
    // CANCELLATION
    // ========================================================

    cancelledAt: {
      type: Date,
      default: null
    },

    cancelledBy: {
      type: String,
      default: null,
      trim: true
    },

    cancellationReason: {
      type: String,
      default: null,
      trim: true
    }
  },

  {
    timestamps: true,
    versionKey: false
  }
);

// ============================================================
// GENERATE BOOKING ID + BOOKING CODE
// ============================================================
//
// Ví dụ:
//
// lần 1:
//
// _id         = BK001
// bookingCode = BKC00001
//
// lần 2:
//
// _id         = BK002
// bookingCode = BKC00002
//
// lần 3:
//
// _id         = BK003
// bookingCode = BKC00003
//
// ============================================================

bookingSchema.pre(
  'validate',
  async function (next) {
    try {
      // ------------------------------------------------------
      // Nếu booking đã có _id và bookingCode thì giữ nguyên
      // ------------------------------------------------------

      if (
        this._id &&
        this.bookingCode
      ) {
        this._id = String(this._id)
          .trim()
          .toUpperCase();

        this.bookingCode =
          String(this.bookingCode)
            .trim()
            .toUpperCase();

        return next();
      }

      const Booking = this.constructor;

      // ------------------------------------------------------
      // Nếu chưa có _id thì tạo số thứ tự tiếp theo
      // ------------------------------------------------------

      if (!this._id) {
        const lastBooking = await Booking
          .findOne({
            _id: /^BK\d+$/
          })
          .sort({
            createdAt: -1
          })
          .select({
            _id: 1
          })
          .lean();

        let nextNumber = 1;

        if (lastBooking?._id) {
          const match =
            String(lastBooking._id).match(
              /^BK(\d+)$/
            );

          if (match) {
            nextNumber =
              Number(match[1]) + 1;
          }
        }

        this._id =
          generateBookingId(nextNumber);

        // ----------------------------------------------------
        // bookingCode độc lập với _id nhưng cùng sequence
        // ----------------------------------------------------

        this.bookingCode =
          generateBookingCode(nextNumber);
      }

      // ------------------------------------------------------
      // Nếu có _id nhưng chưa có bookingCode
      // ------------------------------------------------------

      if (
        this._id &&
        !this.bookingCode
      ) {
        const match =
          String(this._id).match(
            /^BK(\d+)$/
          );

        if (!match) {
          return next(
            new Error(
              'Booking _id không đúng định dạng BKxxx'
            )
          );
        }

        const number =
          Number(match[1]);

        this.bookingCode =
          generateBookingCode(number);
      }

      next();
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// NORMALIZE CUSTOMER
// ============================================================

bookingSchema.pre(
  'validate',
  function (next) {
    try {
      if (this.customer) {
        this.customer =
          String(this.customer)
            .trim()
            .toUpperCase();
      }

      next();
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// VALIDATE CUSTOMER
// ============================================================

bookingSchema.pre(
  'validate',
  function (next) {
    try {
      if (
        this.customer &&
        !isValidCustomerId(this.customer)
      ) {
        return next(
          new Error(
            'Customer phải có định dạng KH001, KH002,...'
          )
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// VALIDATE TIME
// ============================================================

bookingSchema.pre(
  'validate',
  function (next) {
    try {
      if (
        !this.startTime ||
        !this.endTime
      ) {
        return next();
      }

      const [
        startHour,
        startMinute
      ] = this.startTime
        .split(':')
        .map(Number);

      const [
        endHour,
        endMinute
      ] = this.endTime
        .split(':')
        .map(Number);

      const start =
        startHour * 60 +
        startMinute;

      const end =
        endHour * 60 +
        endMinute;

      if (end <= start) {
        return next(
          new Error(
            'Thời gian kết thúc phải lớn hơn thời gian bắt đầu'
          )
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// VALIDATE PRICE & SERVICES
// ============================================================

bookingSchema.pre(
  'validate',
  function (next) {
    try {
      const serviceList = Array.isArray(this.services)
        ? this.services
        : [];

      let calculatedServicesTotal = 0;

      for (const item of serviceList) {
        const price = Number(item?.price || 0);
        const quantity = Number(item?.quantity || 0);
        const lineTotal = price * quantity;

        if (
          !Number.isFinite(price) ||
          price < 0 ||
          !Number.isInteger(quantity) ||
          quantity < 1
        ) {
          return next(
            new Error(
              'Dịch vụ đi kèm không hợp lệ'
            )
          );
        }

        item.lineTotal = lineTotal;
        calculatedServicesTotal += lineTotal;
      }

      this.servicesTotal = calculatedServicesTotal;

      const subtotal = Number(this.subtotal || 0);
      const discountAmount = Number(this.discountAmount || 0);
      const totalPrice = Number(this.totalPrice || 0);

      if (
        !Number.isFinite(subtotal) ||
        subtotal < 0
      ) {
        return next(
          new Error(
            'Subtotal không hợp lệ'
          )
        );
      }

      if (subtotal < this.servicesTotal) {
        return next(
          new Error(
            'Subtotal không được nhỏ hơn tổng tiền dịch vụ đi kèm'
          )
        );
      }

      this.yardSubtotal = subtotal - this.servicesTotal;

      if (
        !Number.isFinite(discountAmount) ||
        discountAmount < 0
      ) {
        return next(
          new Error(
            'Discount amount không hợp lệ'
          )
        );
      }

      if (discountAmount > subtotal) {
        return next(
          new Error(
            'Discount amount không được lớn hơn subtotal'
          )
        );
      }

      if (
        !Number.isFinite(totalPrice) ||
        totalPrice < 0
      ) {
        return next(
          new Error(
            'Total price không hợp lệ'
          )
        );
      }

      const calculatedTotal = Math.max(
        0,
        subtotal - discountAmount
      );

      if (totalPrice !== calculatedTotal) {
        return next(
          new Error(
            'Total price không khớp với subtotal và discountAmount'
          )
        );
      }

      if (
        this.payment &&
        (this.payment.amount === null ||
          this.payment.amount === undefined)
      ) {
        this.payment.amount = totalPrice;
      }

      next();
    } catch (error) {
      next(error);
    }
  }
);

bookingSchema.index({
  customer: 1,
  createdAt: -1
});

bookingSchema.index({
  yard: 1,
  date: 1
});

bookingSchema.index({
  yard: 1,
  subFieldId: 1,
  date: 1
});

module.exports =
  mongoose.models.Booking ||
  mongoose.model(
    'Booking',
    bookingSchema
  );

module.exports.BOOKING_STATUS =
  BOOKING_STATUS;

module.exports.PAYMENT_STATUS =
  PAYMENT_STATUS;

module.exports.generateBookingId =
  generateBookingId;

module.exports.generateBookingCode =
  generateBookingCode;

module.exports.isValidBookingId =
  isValidBookingId;

module.exports.isValidBookingCode =
  isValidBookingCode;

module.exports.isValidCustomerId =
  isValidCustomerId;

module.exports.isValidDateDMY =
  isValidDateDMY;