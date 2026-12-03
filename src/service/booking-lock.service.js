const Booking = require('../models/booking.model');
const BookingSlotLock = require('../models/booking-slot-lock.model');

const HOLDING_MINUTES = 10;

const HOLDING_DURATION_MS =
  HOLDING_MINUTES * 60 * 1000;

const BOOKING_STATUS = Object.freeze({
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
});

/* ============================================================

- PAYMENT STATUS
- ========================================================== */

const PAYMENT_STATUS = Object.freeze({
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
});

/* ============================================================

- REGEX
- ========================================================== */

const DATE_REGEX = /^\d{2}\/\d{2}\/\d{4}$/;

const BOOKING_ID_REGEX = /^BK\d{3,}$/;

const BOOKING_CODE_REGEX = /^BKC\d{5}$/;

const CUSTOMER_ID_REGEX = /^KH\d{3,}$/;

const SLOT_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/* ============================================================

- SERVICES NORMALIZATION
- ========================================================== */

function normalizeServicesInput(services) {
  if (!Array.isArray(services) || services.length === 0) {
    return {
      services: [],
      servicesTotal: 0
    };
  }

  const normalized = [];
  let servicesTotal = 0;

  for (const item of services) {
    const serviceId = String(item?.serviceId || item?._id || '').trim().toUpperCase();
    const name = String(item?.name || '').trim();
    const unit = String(item?.unit || 'lượt').trim() || 'lượt';
    const price = Number(item?.price);
    const quantity = Number(item?.quantity);

    if (!serviceId) {
      throw new Error('Dịch vụ đi kèm thiếu serviceId.');
    }

    if (!name) {
      throw new Error(`Dịch vụ "${serviceId}" thiếu tên.`);
    }

    if (!Number.isFinite(price) || price < 0) {
      throw new Error(`Giá dịch vụ "${serviceId}" không hợp lệ.`);
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error(`Số lượng dịch vụ "${serviceId}" phải là số nguyên lớn hơn 0.`);
    }

    const lineTotal = Math.round(price * quantity);
    servicesTotal += lineTotal;

    normalized.push({
      serviceId,
      name,
      unit,
      price: Math.round(price),
      quantity,
      lineTotal
    });
  }

  return {
    services: normalized,
    servicesTotal
  };
}

/* ============================================================

- DATE - DD/MM/YYYY
- ========================================================== */

function isValidDateDMY(value) {
  if (
    typeof value !== 'string' &&
    !(value instanceof String)
  ) {
    return false;
  }

  const dateString =
    String(value).trim();

  if (!DATE_REGEX.test(dateString)) {
    return false;
  }

  const [
    dayString,
    monthString,
    yearString
  ] = dateString.split('/');

  const day =
    Number(dayString);

  const month =
    Number(monthString);

  const year =
    Number(yearString);

  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year)
  ) {
    return false;
  }

  if (
    year < 1900 ||
    year > 2100
  ) {
    return false;
  }

  if (
    month < 1 ||
    month > 12
  ) {
    return false;
  }

  if (
    day < 1 ||
    day > 31
  ) {
    return false;
  }

  const date =
    new Date(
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

/* ============================================================

- NORMALIZE BOOKING DATE
- ========================================================== */

function normalizeBookingDate(value) {
  const date =
    String(value || '').trim();

  if (!date) {
    throw new Error(
      'date là bắt buộc.'
    );
  }

  if (!isValidDateDMY(date)) {
    throw new Error(
      'Ngày đặt sân phải có định dạng DD/MM/YYYY. Ví dụ: 03/10/2026.'
    );
  }

  return date;
}

/* ============================================================

- CUSTOMER ID
*
- KH001
- KH002
- ========================================================== */

function normalizeCustomerId(customerId) {
  const normalized =
    String(customerId || '')
      .trim()
      .toUpperCase();

  if (!CUSTOMER_ID_REGEX.test(normalized)) {
    throw new Error(
      'Customer ID không hợp lệ. Ví dụ: KH001.'
    );
  }

  return normalized;
}

/* ============================================================

- BOOKING ID
*
- BK001
- BK002
*
- Đây là Booking._id
- ========================================================== */

function normalizeBookingId(bookingId) {
  const normalized =
    String(bookingId || '')
      .trim()
      .toUpperCase();

  if (!BOOKING_ID_REGEX.test(normalized)) {
    throw new Error(
      'Booking ID không hợp lệ. Ví dụ: BK001.'
    );
  }

  return normalized;
}

/* ============================================================

- BOOKING CODE
*
- BKC00001
- BKC00002
*
- Đây KHÔNG phải Booking._id
- ========================================================== */

function isValidBookingCode(bookingCode) {
  return BOOKING_CODE_REGEX.test(
    String(bookingCode || '')
      .trim()
      .toUpperCase()
  );
}

function normalizeBookingCode(bookingCode) {
  const normalized =
    String(bookingCode || '')
      .trim()
      .toUpperCase();

  if (!isValidBookingCode(normalized)) {
    throw new Error(
      'Booking code không hợp lệ. Ví dụ: BKC00001.'
    );
  }

  return normalized;
}

/* ============================================================

- NORMALIZE BOOKING IDENTIFIER
*
- Chấp nhận:
*
- BK001
- BKC00001
*
- Dùng cho các hàm service có thể được gọi từ
- nhiều nơi khác nhau.
- ========================================================== */

function normalizeBookingIdentifier(identifier) {
  const normalized =
    String(identifier || '')
      .trim()
      .toUpperCase();

  if (
    BOOKING_ID_REGEX.test(normalized)
  ) {
    return {
      type: 'id',
      value: normalized
    };
  }

  if (
    BOOKING_CODE_REGEX.test(normalized)
  ) {
    return {
      type: 'code',
      value: normalized
    };
  }

  throw new Error(
    'Booking identifier không hợp lệ. Phải là BK001 hoặc BKC00001.'
  );
}

/* ============================================================

- SLOT UTILITIES
- ========================================================== */

function normalizeSlots(slots) {
  if (!Array.isArray(slots)) {
    return [];
  }

  return [
    ...new Set(
      slots
        .map(slot =>
          String(slot || '').trim()
        )
        .filter(Boolean)
    )
  ];
}

/* ============================================================

- SORT SLOTS
- ========================================================== */

function sortSlots(slots) {
  return [...slots].sort((a, b) => {
    const [ah, am] =
      a.split(':').map(Number);

    const [bh, bm] =
      b.split(':').map(Number);

    return (
      ah * 60 +
      am -
      (bh * 60 + bm)
    );
  });
}

/* ============================================================

- VALIDATE SLOTS
- ========================================================== */

function validateSlots(slots) {
  if (
    !Array.isArray(slots) ||
    slots.length === 0
  ) {
    throw new Error(
      'Danh sách slot không được để trống.'
    );
  }

  for (const slot of slots) {
    if (!SLOT_REGEX.test(slot)) {
      throw new Error(
        `Slot không hợp lệ: ${slot}`
      );
    }

    /*
    - Giữ nguyên quy tắc hiện tại của project:
    - 23:30 không được chọn nếu Booking model
    - chưa hỗ trợ endTime = 24:00.
     */
    if (slot === '23:30') {
      throw new Error(
        'Slot 23:30 không hợp lệ vì thời gian kết thúc sẽ là 24:00.'
      );
    }
  }

  return true;
}

/* ============================================================

- VALIDATE CONTINUOUS SLOTS
- ========================================================== */

function validateContinuousSlots(slots) {
  const sortedSlots =
    sortSlots(slots);

  if (sortedSlots.length <= 1) {
    return true;
  }

  for (
    let i = 1;
    i < sortedSlots.length;
    i++
  ) {
    const previous =
      sortedSlots[i - 1];

    const current =
      sortedSlots[i];

    const [ph, pm] =
      previous.split(':').map(Number);

    const [ch, cm] =
      current.split(':').map(Number);

    const previousMinutes =
      ph * 60 + pm;

    const currentMinutes =
      ch * 60 + cm;

    if (
      currentMinutes -
      previousMinutes !== 30
    ) {
      throw new Error(
        'Các slot phải liên tiếp nhau.'
      );
    }
  }

  return true;
}

/* ============================================================

- GET START TIME
- ========================================================== */

function getStartTime(slots) {
  const sortedSlots =
    sortSlots(slots);

  if (sortedSlots.length === 0) {
    throw new Error(
      'Không thể xác định startTime vì danh sách slot trống.'
    );
  }

  return sortedSlots[0];
}

/* ============================================================

- GET END TIME
- ========================================================== */

function getEndTime(slots) {
  const sortedSlots =
    sortSlots(slots);

  if (sortedSlots.length === 0) {
    throw new Error(
      'Không thể xác định endTime vì danh sách slot trống.'
    );
  }

  const lastSlot =
    sortedSlots[
      sortedSlots.length - 1
    ];

  const [hour, minute] =
    lastSlot.split(':').map(Number);

  const totalMinutes =
    hour * 60 +
    minute +
    30;

  if (totalMinutes >= 24 * 60) {
    throw new Error(
      'Thời gian kết thúc không hợp lệ. Booking không được kết thúc sau 23:59.'
    );
  }

  const endHour =
    Math.floor(totalMinutes / 60);

  const endMinute =
    totalMinutes % 60;

  return (
    String(endHour).padStart(2, '0') +
    ':' +
    String(endMinute).padStart(2, '0')
  );
}

/* ============================================================

- FIND BOOKING BY BOOKING CODE
*
- Chỉ dành cho nơi thực sự cần BKC.
- ========================================================== */

async function findBooking(
  bookingCode,
  options = {}
) {
  const normalizedBookingCode =
    normalizeBookingCode(
      bookingCode
    );

  let query =
    Booking.findOne({
      bookingCode:
        normalizedBookingCode
    });

  if (options.lean) {
    query = query.lean();
  }

  return query.exec();
}

/* ============================================================

- FIND BOOKING BY INTERNAL ID
*
- BK001
*
- Booking._id
- ========================================================== */

async function findBookingById(
  bookingId,
  options = {}
) {
  const normalizedBookingId =
    normalizeBookingId(
      bookingId
    );

  let query =
    Booking.findOne({
      _id:
        normalizedBookingId
    });

  if (options.lean) {
    query = query.lean();
  }

  return query.exec();
}

/* ============================================================

- FIND BOOKING BY ID OR BOOKING CODE
*
- BK001
- BKC00001
*
- Đây là hàm QUAN TRỌNG cho lock service.
- ========================================================== */

async function findBookingByIdentifier(
  identifier,
  options = {}
) {
  const normalized =
    normalizeBookingIdentifier(
      identifier
    );

  let query;

  if (normalized.type === 'id') {
    query =
      Booking.findOne({
        _id:
          normalized.value
      });
  } else {
    query =
      Booking.findOne({
        bookingCode:
          normalized.value
      });
  }

  if (options.lean) {
    query = query.lean();
  }

  return query.exec();
}

/* ============================================================

- HOLD SLOTS
- ========================================================== */

async function holdSlots({
  yardId,
  subFieldId,
  subFieldName,
  customerId,
  date,
  slots,
  services = [],
  yardSubtotal,
  servicesTotal: passedServicesTotal,
  subtotal,
  discountAmount = 0,
  totalPrice,
  voucher = null,
  categoryId = '',
  categoryName = '',
  typeYardId = '',
  typeYardName = ''
}) {
  /* ========================================================

  - VALIDATE BASIC INPUT
  - ====================================================== */

  if (!yardId) {
    throw new Error(
      'yardId là bắt buộc.'
    );
  }

  if (!subFieldId) {
    throw new Error(
      'subFieldId là bắt buộc.'
    );
  }

  if (!customerId) {
    throw new Error(
      'customerId là bắt buộc.'
    );
  }

  /* ========================================================

  - CUSTOMER
  - ====================================================== */

  const normalizedCustomerId =
    normalizeCustomerId(
      customerId
    );

  /* ========================================================

  - DATE
  - ====================================================== */

  const normalizedDate =
    normalizeBookingDate(date);

  /* ========================================================

  - SLOTS
  - ====================================================== */

  const normalizedSlots =
    normalizeSlots(slots);

  validateSlots(
    normalizedSlots
  );

  validateContinuousSlots(
    normalizedSlots
  );

  const sortedSlots =
    sortSlots(normalizedSlots);

  /* ========================================================

  - SERVICES & PRICE
  - ====================================================== */

  const {
    services: normalizedServices,
    servicesTotal: calculatedServicesTotal
  } = normalizeServicesInput(services);

  const finalServicesTotal =
    passedServicesTotal !== undefined && passedServicesTotal !== null
      ? Number(passedServicesTotal)
      : calculatedServicesTotal;

  if (
    !Number.isFinite(finalServicesTotal) ||
    finalServicesTotal < 0
  ) {
    throw new Error(
      'servicesTotal không hợp lệ.'
    );
  }

  const finalSubtotal =
    subtotal !== undefined && subtotal !== null
      ? Number(subtotal)
      : Number(yardSubtotal || 0) + finalServicesTotal;

  const finalDiscount =
    Number(discountAmount || 0);

  if (
    !Number.isFinite(finalSubtotal) ||
    finalSubtotal < 0
  ) {
    throw new Error(
      'Subtotal không hợp lệ.'
    );
  }

  if (finalSubtotal < finalServicesTotal) {
    throw new Error(
      'Subtotal không được nhỏ hơn tổng tiền dịch vụ đi kèm.'
    );
  }

  const finalYardSubtotal =
    yardSubtotal !== undefined && yardSubtotal !== null
      ? Number(yardSubtotal)
      : finalSubtotal - finalServicesTotal;

  if (
    !Number.isFinite(finalYardSubtotal) ||
    finalYardSubtotal < 0
  ) {
    throw new Error(
      'yardSubtotal không hợp lệ.'
    );
  }

  if (
    !Number.isFinite(finalDiscount) ||
    finalDiscount < 0
  ) {
    throw new Error(
      'discountAmount không hợp lệ.'
    );
  }

  if (
    finalDiscount >
    finalSubtotal
  ) {
    throw new Error(
      'Số tiền giảm giá không được lớn hơn subtotal.'
    );
  }

  const calculatedTotal =
    finalSubtotal -
    finalDiscount;

  if (
    totalPrice !== undefined &&
    Number(totalPrice) !==
    calculatedTotal
  ) {
    throw new Error(
      `totalPrice không hợp lệ. Phải bằng ${calculatedTotal}.`
    );
  }

  /* ========================================================

  - CHECK EXISTING LOCKS
  - ====================================================== */

  const lockCheckTime = new Date();

  await BookingSlotLock.deleteMany({
    yard: String(yardId),
    subFieldId: String(subFieldId),
    date: normalizedDate,
    slot: { $in: sortedSlots },
    isPermanent: false,
    expiresAt: { $lte: lockCheckTime }
  });

  const existingLocks =
    await BookingSlotLock.find({
      yard:
        String(yardId),

      subFieldId:
        String(subFieldId),

      date:
        normalizedDate,

      slot: {
        $in:
          sortedSlots
      },

      $or: [
        { isPermanent: true },
        { expiresAt: { $gt: lockCheckTime } }
      ]
    }).lean();

  if (existingLocks.length > 0) {
    const lockedSlots =
      existingLocks.map(
        lock => lock.slot
      );

    const slotConflictError = new Error(
      `Một hoặc nhiều slot đã được giữ: ${lockedSlots.join(', ')}`
    );
    slotConflictError.code = 'SLOT_UNAVAILABLE';
    throw slotConflictError;
  }

  /* ========================================================

  - CREATE EXPIRATION
  - ====================================================== */

  const expiresAt =
    new Date(
      Date.now() +
      HOLDING_DURATION_MS
    );

  /* ========================================================

  - CREATE BOOKING
  - ====================================================== */

  const booking =
    new Booking({
      yard:
        String(yardId),

      subFieldId:
        String(subFieldId),

      subFieldName:
        String(subFieldName || ''),

      categoryId:
        String(categoryId || ''),

      categoryName:
        String(categoryName || ''),

      typeYardId:
        String(typeYardId || ''),

      typeYardName:
        String(typeYardName || ''),

      customer:
        normalizedCustomerId,

      date:
        normalizedDate,

      startTime:
        getStartTime(
          sortedSlots
        ),

      endTime:
        getEndTime(
          sortedSlots
        ),

      slots:
        sortedSlots,

      services:
        normalizedServices,

      yardSubtotal:
        finalYardSubtotal,

      servicesTotal:
        finalServicesTotal,

      subtotal:
        finalSubtotal,

      discountAmount:
        finalDiscount,

      totalPrice:
        calculatedTotal,

      status:
        BOOKING_STATUS.HOLDING,

      expiresAt,

      payment: {
        method: null,

        status:
          PAYMENT_STATUS.HOLDING,

        amount:
          calculatedTotal,

        transactionId: null,

        paidAt: null
      },

      voucher:
        voucher || null
    });

  /* ========================================================

  - SAVE BOOKING
  - ====================================================== */

  await booking.save();

  /* ========================================================

  - VALIDATE GENERATED BOOKING ID
  - ====================================================== */

  if (
    !booking._id ||
    !BOOKING_ID_REGEX.test(
      String(booking._id)
    )
  ) {
    await Booking.deleteOne({
      _id:
        booking._id
    });

    throw new Error(
      'Booking được tạo nhưng _id không đúng định dạng BKxxx.'
    );
  }

  /* ========================================================

  - VALIDATE GENERATED BOOKING CODE
  - ====================================================== */

  if (
    !booking.bookingCode ||
    !isValidBookingCode(
      booking.bookingCode
    )
  ) {
    await Booking.deleteOne({
      _id:
        booking._id
    });

    throw new Error(
      'Booking được tạo nhưng bookingCode không đúng định dạng BKCxxxxx.'
    );
  }

  /* ========================================================

  - CREATE SLOT LOCKS
  *
  - QUAN TRỌNG:
  *
  - Booking._id = BK001
  *
  - BookingSlotLock.bookingId = BK001
  *
  - KHÔNG lưu BKC00001 vào bookingId.
  - ====================================================== */

  const lockDocuments =
    sortedSlots.map(slot => ({
      bookingId:
        String(booking._id),

      yard:
        String(yardId),

      subFieldId:
        String(subFieldId),

      date:
        normalizedDate,

      slot,

      lockedAt:
        new Date(),

      expiresAt,

      isPermanent:
        false
    }));

  /* ========================================================

  - INSERT LOCKS
  - ====================================================== */

  try {
    await BookingSlotLock.insertMany(
      lockDocuments,
      {
        ordered: true
      }
    );
  } catch (error) {
    /* ======================================================
    - ROLLBACK LOCKS
    - ==================================================== */

    await BookingSlotLock.deleteMany({
      bookingId:
        String(booking._id)
    });

    await Booking.deleteOne({
      _id:
        booking._id
    });

    /* ======================================================
    - DUPLICATE LOCK
    - ==================================================== */

    if (error?.code === 11000) {
      const slotConflictError = new Error(
        'Một hoặc nhiều slot vừa được người khác đặt. Vui lòng chọn slot khác.'
      );
      slotConflictError.code = 'SLOT_UNAVAILABLE';
      throw slotConflictError;
    }

    throw error;
  }

  /* ========================================================

  - RETURN BOOKING
  - ====================================================== */

  return booking;
}

/* ============================================================

- CHECK BOOKING HOLDING
*
- Hàm này giữ tương thích với code thanh toán cũ:
- nhận BKCxxxxx.
- ========================================================== */

async function checkBookingHolding(
  bookingCode
) {
  const booking =
    await findBooking(
      bookingCode
    );

  if (!booking) {
    return {
      exists: false,
      isHolding: false,
      expired: false
    };
  }

  const now =
    Date.now();

  const expiresAt =
    booking.expiresAt
      ? booking.expiresAt.getTime()
      : null;

  const expired =
    booking.status ===
      BOOKING_STATUS.HOLDING &&
    expiresAt !== null &&
    expiresAt <= now;

  /* ========================================================

  - AUTO CANCEL
  - ====================================================== */

  if (expired) {
    await cancelExpiredBooking(
      booking
    );

    return {
      exists: true,

      isHolding: false,

      expired: true,

      bookingId:
        booking._id,

      bookingCode:
        booking.bookingCode,

      status:
        BOOKING_STATUS.CANCELLED
    };
  }

  const isHolding =
    booking.status ===
      BOOKING_STATUS.HOLDING &&
    (
      !expiresAt ||
      expiresAt > now
    );

  const {
    services,
    servicesTotal: calcServicesTotal
  } = normalizeServicesInput(booking.services || []);
  const servicesTotal =
    booking.servicesTotal !== undefined && booking.servicesTotal !== null
      ? Number(booking.servicesTotal)
      : calcServicesTotal;
  const yardSubtotal =
    booking.yardSubtotal !== undefined && booking.yardSubtotal !== null
      ? Number(booking.yardSubtotal)
      : Math.max(0, Number(booking.subtotal || 0) - servicesTotal);

  return {
    exists: true,

    isHolding,

    expired: false,

    bookingId:
      booking._id,

    bookingCode:
      booking.bookingCode,

    status:
      booking.status,

    paymentStatus:
      booking.payment?.status ||
      null,

    customer:
      booking.customer,

    date:
      booking.date,

    startTime:
      booking.startTime,

    endTime:
      booking.endTime,

    services,

    yardSubtotal,

    servicesTotal,

    subtotal:
      booking.subtotal,

    discountAmount:
      booking.discountAmount,

    totalPrice:
      booking.totalPrice,

    expiresAt:
      booking.expiresAt,

    expiresAtTimestamp:
      booking.expiresAt
        ? booking.expiresAt.getTime()
        : null,

    remainingSeconds:
      isHolding &&
      expiresAt
        ? Math.max(
            0,
            Math.floor(
              (
                expiresAt -
                now
              ) / 1000
            )
          )
        : 0,

    booking
  };
}

/* ============================================================

- CANCEL EXPIRED BOOKING
- ========================================================== */

async function cancelExpiredBooking(
  booking
) {
  if (!booking) {
    return null;
  }

  if (
    booking.status !==
      BOOKING_STATUS.HOLDING
  ) {
    return booking;
  }

  booking.status =
    BOOKING_STATUS.CANCELLED;

  booking.cancelledBy =
    'system';

  /*

  - Ưu tiên field mới cancelReason.
  - Fallback cancellationReason nếu schema cũ vẫn còn.
    */
  if (
    booking.schema?.path('cancelReason')
  ) {
    booking.cancelReason =
      'Hết thời gian giữ sân.';
  }

  if (
    booking.schema?.path('cancellationReason')
  ) {
    booking.cancellationReason =
      'Hết thời gian giữ sân.';
  }

  booking.cancelledAt =
    new Date();

  booking.expiresAt =
    null;

  if (booking.payment) {
    booking.payment.status =
      PAYMENT_STATUS.CANCELLED;
  }

  await booking.save();

  /* ========================================================

  - RELEASE LOCKS
  *
  - Luôn dùng BK = booking._id.
  - ====================================================== */

  await BookingSlotLock.deleteMany({
    bookingId:
      String(booking._id)
  });

  return booking;
}

/* ============================================================

- CANCEL HOLDING BOOKING
*
- Customer flow:
- BKCxxxxx
- ========================================================== */

async function cancelHoldingBooking(
  bookingCode,
  customerId
) {
  const normalizedBookingCode =
    normalizeBookingCode(
      bookingCode
    );

  const normalizedCustomerId =
    normalizeCustomerId(
      customerId
    );

  const booking =
    await Booking.findOne({
      bookingCode:
        normalizedBookingCode,

      customer:
        normalizedCustomerId,

      status:
        BOOKING_STATUS.HOLDING
    });

  if (!booking) {
    throw new Error(
      'Không tìm thấy booking holding hoặc booking không thuộc khách hàng này.'
    );
  }

  /* ========================================================

  - CANCEL
  - ====================================================== */

  booking.status =
    BOOKING_STATUS.CANCELLED;

  booking.cancelledBy =
    'customer';

  if (
    booking.schema?.path('cancelReason')
  ) {
    booking.cancelReason =
      'Khách hàng hủy booking.';
  }

  if (
    booking.schema?.path('cancellationReason')
  ) {
    booking.cancellationReason =
      'Khách hàng hủy booking.';
  }

  booking.cancelledAt =
    new Date();

  booking.expiresAt =
    null;

  if (booking.payment) {
    booking.payment.status =
      PAYMENT_STATUS.CANCELLED;
  }

  await booking.save();

  /* ========================================================

  - RELEASE LOCKS
  - ====================================================== */

  const releaseResult =
    await BookingSlotLock.deleteMany({
      bookingId:
        String(booking._id)
    });

  return {
    success: true,

    bookingId:
      booking._id,

    bookingCode:
      booking.bookingCode,

    customer:
      booking.customer,

    status:
      booking.status,

    paymentStatus:
      booking.payment?.status ||
      PAYMENT_STATUS.CANCELLED,

    releasedLocks:
      releaseResult.deletedCount || 0,

    booking
  };
}

/* ============================================================

- GET BOOKING LOCKS
*
- Nhận được cả:
*
- BK001
- BKC00001
*
- Nhưng query lock bằng BK001.
- ========================================================== */

async function getBookingLocks(
  identifier
) {
  const booking =
    await findBookingByIdentifier(
      identifier
    );

  if (!booking) {
    throw new Error(
      'Không tìm thấy booking.'
    );
  }

  return BookingSlotLock.find({
    bookingId:
      String(booking._id)
  })
    .sort({
      date: 1,
      slot: 1
    })
    .lean();
}

/* ============================================================

- ALIAS
- ========================================================== */

const getLocksByBooking =
  getBookingLocks;

/* ============================================================

- MAKE LOCKS PERMANENT
*
- CÓ THỂ NHẬN:
*
- BK001
- BKC00001
*
- Nhưng lock luôn update theo:
*
- booking._id = BK001
- ========================================================== */

async function makeBookingLocksPermanent(
  identifier
) {
  const booking =
    await findBookingByIdentifier(
      identifier
    );

  if (!booking) {
    throw new Error(
      'Không tìm thấy booking.'
    );
  }

  /*

  - Chỉ booking đã paid mới được permanent.
  *
  - Tuy nhiên không ép check ở đây để service
  - vẫn tương thích các flow cũ.
    */
  const result =
    await BookingSlotLock.updateMany(
      {
        bookingId:
          String(booking._id)
      },
      {
        $set: {
          isPermanent: true,
          expiresAt: null
        }
      }
    );

  return {
    success: true,

    bookingId:
      booking._id,

    bookingCode:
      booking.bookingCode,

    modifiedCount:
      result.modifiedCount || 0
  };
}

/* ============================================================

- RELEASE BOOKING LOCKS
*
- CÓ THỂ NHẬN:
*
- BK001
- BKC00001
*
- Nhưng delete lock bằng:
*
- booking._id = BK001
- ========================================================== */

async function releaseBookingLocks(
  identifier
) {
  const booking =
    await findBookingByIdentifier(
      identifier
    );

  if (!booking) {
    throw new Error(
      'Không tìm thấy booking.'
    );
  }

  const result =
    await BookingSlotLock.deleteMany({
      bookingId:
        String(booking._id)
    });

  return {
    success: true,

    bookingId:
      booking._id,

    bookingCode:
      booking.bookingCode,

    releasedLocks:
      result.deletedCount || 0
  };
}

/* ============================================================

- GET LOCKED SLOTS
- ========================================================== */

async function getLockedSlots({
  yardId,
  subFieldId,
  date
}) {
  const normalizedDate =
    normalizeBookingDate(date);

  const locks =
    await BookingSlotLock.find({
      yard:
        String(yardId),

      subFieldId:
        String(subFieldId),

      date:
        normalizedDate,

      $or: [
        { isPermanent: true },
        { expiresAt: { $gt: new Date() } }
      ]
    })
      .sort({
        slot: 1
      })
      .lean();

  return locks.map(
    lock => lock.slot
  );
}

/* ============================================================

- GET SLOT STATUSES
- ========================================================== */

async function getSlotStatuses({
  yardId,
  subFieldId,
  date,
  slots = []
}) {
  const normalizedDate =
    normalizeBookingDate(date);

  const normalizedSlots =
    normalizeSlots(slots);

  const query = {
    yard:
      String(yardId),

    subFieldId:
      String(subFieldId),

    date:
      normalizedDate,

    $or: [
      { isPermanent: true },
      { expiresAt: { $gt: new Date() } }
    ]
  };

  if (
    normalizedSlots.length > 0
  ) {
    query.slot = {
      $in:
        normalizedSlots
    };
  }

  const locks =
    await BookingSlotLock.find(
      query
    ).lean();

  const lockMap =
    new Map();

  for (const lock of locks) {
    lockMap.set(
      lock.slot,
      lock
    );
  }

  return normalizedSlots.map(
    slot => {
      const lock =
        lockMap.get(slot);

      return {
        slot,

        locked:
          Boolean(lock),

        bookingId:
          lock?.bookingId ||
          null,

        /*
        - bookingCode không nằm trong Lock.
         *
        - Nếu frontend cần BKC thì phải lookup Booking
        - từ bookingId.
         */
        bookingCode:
          null,

        isPermanent:
          Boolean(
            lock?.isPermanent
          ),

        expiresAt:
          lock?.expiresAt ||
          null
      };
    }
  );
}

/* ============================================================

- CHECK ONE SLOT
- ========================================================== */

async function isSlotLocked({
  yardId,
  subFieldId,
  date,
  slot
}) {
  const normalizedDate =
    normalizeBookingDate(date);

  const normalizedSlot =
    String(slot || '').trim();

  if (
    !SLOT_REGEX.test(
      normalizedSlot
    )
  ) {
    throw new Error(
      `Slot không hợp lệ: ${normalizedSlot}`
    );
  }

  if (normalizedSlot === '23:30') {
    throw new Error(
      'Slot 23:30 không hợp lệ vì thời gian kết thúc sẽ là 24:00.'
    );
  }

  const lock =
    await BookingSlotLock.findOne({
      yard:
        String(yardId),

      subFieldId:
        String(subFieldId),

      date:
        normalizedDate,

      slot:
        normalizedSlot
    }).lean();

  if (!lock) {
    return false;
  }

  /* ========================================================

  - PERMANENT LOCK
  - ====================================================== */

  if (lock.isPermanent) {
    return true;
  }

  /* ========================================================

  - EXPIRED TEMPORARY LOCK
  - ====================================================== */

  if (
    lock.expiresAt &&
    lock.expiresAt <= new Date()
  ) {
    await BookingSlotLock.deleteOne({
      _id:
        lock._id
    });

    return false;
  }

  return true;
}

/* ============================================================

- RELEASE EXPIRED HOLDINGS
- ========================================================== */

async function releaseExpiredHoldings() {
  const now =
    new Date();

  const expiredBookings =
    await Booking.find({
      status:
        BOOKING_STATUS.HOLDING,

      expiresAt: {
        $ne: null,

        $lte: now
      }
    });

  let cancelledCount = 0;

  let releasedLocks = 0;

  /* ========================================================

  - CANCEL EXPIRED BOOKINGS
  - ====================================================== */

  for (
    const booking of expiredBookings
  ) {
    const locks =
      await BookingSlotLock.countDocuments({
        bookingId:
          String(booking._id)
      });

    await cancelExpiredBooking(
      booking
    );

    releasedLocks +=
      locks;

    cancelledCount++;
  }

  /* ========================================================

  - CLEANUP ORPHAN TEMPORARY LOCKS
  - ====================================================== */

  const orphanLocks =
    await BookingSlotLock.deleteMany({
      isPermanent:
        false,

      expiresAt: {
        $ne: null,

        $lte: now
      }
    });

  releasedLocks +=
    orphanLocks.deletedCount || 0;

  return {
    success: true,

    cancelledBookings:
      cancelledCount,

    releasedLocks
  };
}

/* ============================================================

- ALIAS
- ========================================================== */

const releaseExpiredLocks =
  releaseExpiredHoldings;

/* ============================================================

- EXPORT
- ========================================================== */

module.exports = {

  /* ----------------------------------------------------------

  - CONFIG
  - -------------------------------------------------------- */

  HOLDING_MINUTES,

  HOLDING_DURATION_MS,

  /* ----------------------------------------------------------

  - STATUS
  - -------------------------------------------------------- */

  BOOKING_STATUS,

  PAYMENT_STATUS,

  /* ----------------------------------------------------------

  - DATE
  - -------------------------------------------------------- */

  isValidDateDMY,

  normalizeBookingDate,

  /* ----------------------------------------------------------

  - CUSTOMER
  - -------------------------------------------------------- */

  normalizeCustomerId,

  /* ----------------------------------------------------------

  - BOOKING ID / CODE
  - -------------------------------------------------------- */

  normalizeBookingId,

  isValidBookingCode,

  normalizeBookingCode,

  normalizeBookingIdentifier,

  /* ----------------------------------------------------------

  - SLOT UTILITIES
  - -------------------------------------------------------- */

  normalizeSlots,

  validateSlots,

  validateContinuousSlots,

  sortSlots,

  getStartTime,

  getEndTime,

  /* ----------------------------------------------------------

  - BOOKING
  - -------------------------------------------------------- */

  findBooking,

  findBookingById,

  findBookingByIdentifier,

  holdSlots,

  checkBookingHolding,

  cancelHoldingBooking,

  cancelExpiredBooking,

  /* ----------------------------------------------------------

  - LOCKS
  - -------------------------------------------------------- */

  getBookingLocks,

  getLocksByBooking,

  makeBookingLocksPermanent,

  releaseBookingLocks,

  getLockedSlots,

  getSlotStatuses,

  isSlotLocked,

  releaseExpiredHoldings,

  releaseExpiredLocks
};