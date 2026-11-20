const mongoose = require('mongoose');

function isDateFormatDMY(value) {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(
    String(value || '').trim()
  );
}

function isValidDateDMY(value) {
  if (
    typeof value !== 'string' &&
    !(value instanceof String)
  ) {
    return false;
  }

  const dateString = String(value).trim();

  if (!isDateFormatDMY(dateString)) {
    return false;
  }

  const [
    dayString,
    monthString,
    yearString
  ] = dateString.split('/');

  const day = Number(dayString);
  const month = Number(monthString);
  const year = Number(yearString);

  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year)
  ) {
    return false;
  }

  // Giới hạn năm để tránh dữ liệu bất thường
  if (year < 1900 || year > 2100) {
    return false;
  }

  if (month < 1 || month > 12) {
    return false;
  }

  if (day < 1 || day > 31) {
    return false;
  }

  const date = new Date(
    Date.UTC(
      year,
      month - 1,
      day
    )
  );

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidSlot(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(
    String(value || '').trim()
  );
}

const bookingSlotLockSchema = new mongoose.Schema(
  {
    bookingId: {
      type: String,
      ref: 'Booking',
      required: [true, 'bookingId là bắt buộc'],
      trim: true,
      uppercase: true,
      match: /^BK\d{3,}$/
    },

    yard: {
      type: String,
      required: [true, 'yard là bắt buộc'],
      trim: true,
      index: true
    },

    subFieldId: {
      type: String,
      required: [true, 'subFieldId là bắt buộc'],
      trim: true,
      index: true
    },

    date: {
      type: String,
      required: [true, 'date là bắt buộc'],
      trim: true,
      index: true,
      validate: {
        validator: isValidDateDMY,
        message:
          'Ngày tháng năm phải có định dạng DD/MM/YYYY và là ngày hợp lệ'
      }
    },

    slot: {
      type: String,
      required: [true, 'slot là bắt buộc'],
      trim: true,
      validate: {
        validator: isValidSlot,
        message:
          'slot phải có định dạng HH:mm'
      }
    },

    lockedAt: {
      type: Date,
      default: Date.now,
      required: true
    },

    expiresAt: {
      type: Date,
      required: true,
      index: true
    },

    isPermanent: {
      type: Boolean,
      default: false,
      index: true
    }
  },
  {
    collection: 'booking_slot_locks',
    timestamps: true,
    versionKey: false
  }
);

bookingSlotLockSchema.index(
  {
    yard: 1,
    subFieldId: 1,
    date: 1,
    slot: 1
  },
  {
    unique: true,
    name: 'unique_yard_subfield_date_slot'
  }
);

bookingSlotLockSchema.index(
  {
    bookingId: 1,
    isPermanent: 1
  },
  {
    name: 'booking_lock_status'
  }
);

module.exports =
  mongoose.models.BookingSlotLock ||
  mongoose.model(
    'BookingSlotLock',
    bookingSlotLockSchema
  );