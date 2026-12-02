const Booking = require('../models/booking.model');
const Yard = require('../models/yard.model');
const Voucher = require('../models/voucher.model');
const UserVoucher = require('../models/user-voucher.model');
const Area = require('../models/area.model');
const Subfield = require('../models/sub-fields.model');
const TypeYard = require('../models/type-yards.model');

// ============================================================
// BOOKING STATUS
// ============================================================

const BOOKING_STATUS = {
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
};

// ============================================================
// PAYMENT STATUS
// ============================================================

const PAYMENT_STATUS = {
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
};

// ============================================================
// PAYMENT METHODS
// ============================================================

const PAYMENT_METHODS = [
  'cash',
  'bank_transfer',
  'momo',
  'vnpay',
  'zalopay'
];

// ============================================================
// USER
// ============================================================

function getUserId(request) {
  return String(
    request.user?.userId ||
    request.user?._id ||
    request.user?.id ||
    request.user?.sub ||
    ''
  ).trim();
}

// ============================================================
// COMMON
// ============================================================

function normalizeId(value) {
  if (
    value === undefined ||
    value === null
  ) {
    return '';
  }

  return String(value).trim();
}

function sameId(a, b) {
  return (
    normalizeId(a) ===
    normalizeId(b)
  );
}

function toMoney(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 0;
  }

  return Math.round(number);
}

function normalizeBookingServices(booking) {
  const list = Array.isArray(booking?.services)
    ? booking.services
    : [];

  return list.map((item) => {
    const price = toMoney(item?.price);
    const quantity = Math.max(0, Number(item?.quantity || 0));
    const lineTotal = toMoney(
      item?.lineTotal !== undefined && item?.lineTotal !== null
        ? item.lineTotal
        : price * quantity
    );

    return {
      serviceId: normalizeId(item?.serviceId).toUpperCase(),
      name: normalizeId(item?.name),
      unit: normalizeId(item?.unit) || 'lượt',
      price,
      quantity,
      lineTotal
    };
  });
}

function getServicesTotal(booking) {
  if (
    booking?.servicesTotal !== undefined &&
    booking?.servicesTotal !== null
  ) {
    return toMoney(booking.servicesTotal);
  }

  return normalizeBookingServices(booking).reduce(
    (sum, item) => sum + toMoney(item.lineTotal),
    0
  );
}

function getYardSubtotal(booking, subtotalValue, servicesTotalValue) {
  if (
    booking?.yardSubtotal !== undefined &&
    booking?.yardSubtotal !== null
  ) {
    return toMoney(booking.yardSubtotal);
  }

  return Math.max(0, toMoney(subtotalValue) - toMoney(servicesTotalValue));
}

// ============================================================
// BOOKING CODE
// ============================================================

function normalizeBookingCode(value) {
  return normalizeId(value).toUpperCase();
}

function isValidBookingCode(value) {
  return /^BKC\d{5}$/.test(
    normalizeBookingCode(value)
  );
}

// ============================================================
// BOOKING ID
// ============================================================

function normalizeBookingId(value) {
  return normalizeId(value).toUpperCase();
}

function isValidBookingId(value) {
  return /^BK\d{3,}$/.test(
    normalizeBookingId(value)
  );
}

// ============================================================
// FIND BOOKING BY BOOKING CODE
// ============================================================
//
// bookingCode = BKC00001
// Booking._id = BK001
//
// KHÔNG BAO GIỜ dùng bookingCode làm _id.
// ============================================================

async function findBookingByCode(
  bookingCode,
  lean = false
) {
  const normalizedCode =
    normalizeBookingCode(
      bookingCode
    );

  if (
    !isValidBookingCode(
      normalizedCode
    )
  ) {
    return null;
  }

  const query =
    Booking.findOne({
      bookingCode:
        normalizedCode
    });

  if (lean) {
    return query.lean();
  }

  return query;
}

// ============================================================
// STATUS NORMALIZATION
// ============================================================

function normalizePaymentStatus(status) {
  const value =
    normalizeId(status)
      .toLowerCase();

  switch (value) {
    case 'holding':
    case 'waiting':
      return PAYMENT_STATUS.HOLDING;

    case 'pending_payment':
    case 'pending-payment':
    case 'pending payment':
    case 'pending':
    case 'submitted':
      return PAYMENT_STATUS.PENDING_PAYMENT;

    case 'paid':
    case 'approved':
    case 'approve':
    case 'confirmed':
      return PAYMENT_STATUS.PAID;

    case 'cancelled':
    case 'canceled':
    case 'cancel':
    case 'rejected':
      return PAYMENT_STATUS.CANCELLED;

    default:
      return PAYMENT_STATUS.HOLDING;
  }
}

function normalizeBookingStatus(status) {
  const value =
    normalizeId(status)
      .toLowerCase();

  switch (value) {
    case 'holding':
      return BOOKING_STATUS.HOLDING;

    case 'pending_payment':
    case 'pending-payment':
    case 'pending payment':
    case 'pending':
      return BOOKING_STATUS.PENDING_PAYMENT;

    case 'paid':
      return BOOKING_STATUS.PAID;

    case 'cancelled':
    case 'canceled':
    case 'cancel':
      return BOOKING_STATUS.CANCELLED;

    default:
      return value;
  }
}

// ============================================================
// STATUS LABEL
// ============================================================

function getBookingStatusLabel(status) {
  switch (
    normalizeBookingStatus(status)
  ) {
    case BOOKING_STATUS.HOLDING:
      return 'Đang giữ sân';

    case BOOKING_STATUS.PENDING_PAYMENT:
      return 'Chờ duyệt thanh toán';

    case BOOKING_STATUS.PAID:
      return 'Đã thanh toán';

    case BOOKING_STATUS.CANCELLED:
      return 'Đã hủy';

    default:
      return 'Không xác định';
  }
}

function getPaymentStatusLabel(status) {
  switch (
    normalizePaymentStatus(status)
  ) {
    case PAYMENT_STATUS.HOLDING:
      return 'Đang giữ sân';

    case PAYMENT_STATUS.PENDING_PAYMENT:
      return 'Chờ duyệt thanh toán';

    case PAYMENT_STATUS.PAID:
      return 'Đã thanh toán';

    case PAYMENT_STATUS.CANCELLED:
      return 'Đã hủy';

    default:
      return 'Không xác định';
  }
}

// ============================================================
// VOUCHER CODE
// ============================================================

function getVoucherCode(body = {}) {
  return normalizeId(
    body.voucherCode ||
    body.voucherCodeInput ||
    body.code ||
    ''
  ).toUpperCase();
}

// ============================================================
// VOUCHER VALIDATION
// ============================================================
//
// Voucher hiện tại:
//
// {
//   code,
//   ownerId,
//   yardId,
//   discountValue,
//   quantity,
//   usedCount,
//   startDate,
//   endDate,
//   status
// }
//
// KHÔNG dùng:
// discountType
// percentage
// maxDiscount
// minOrderValue
// startAt
// endAt
// ============================================================

function validateVoucherData(voucher) {
  if (!voucher) {
    return {
      valid: false,
      message:
        'Không tìm thấy voucher.'
    };
  }

  // ----------------------------------------------------------
  // STATUS
  // ----------------------------------------------------------

  const status =
    normalizeId(
      voucher.status
    ).toLowerCase();

  if (status !== 'active') {
    return {
      valid: false,
      message:
        'Voucher hiện không hoạt động.'
    };
  }

  // ----------------------------------------------------------
  // DATE
  // ----------------------------------------------------------

  const now = new Date();

  if (voucher.startDate) {
    const startDate =
      new Date(
        voucher.startDate
      );

    if (
      !Number.isNaN(
        startDate.getTime()
      ) &&
      now < startDate
    ) {
      return {
        valid: false,
        message:
          'Voucher chưa đến thời gian sử dụng.'
      };
    }
  }

  if (voucher.endDate) {
    const endDate =
      new Date(
        voucher.endDate
      );

    if (
      !Number.isNaN(
        endDate.getTime()
      ) &&
      now > endDate
    ) {
      return {
        valid: false,
        message:
          'Voucher đã hết hạn.'
      };
    }
  }

  // ----------------------------------------------------------
  // QUANTITY
  // ----------------------------------------------------------

  const quantity =
    Number(
      voucher.quantity
    );

  const usedCount =
    Number(
      voucher.usedCount || 0
    );

  if (
    !Number.isFinite(
      quantity
    ) ||
    quantity <= 0
  ) {
    return {
      valid: false,
      message:
        'Số lượng voucher không hợp lệ.'
    };
  }

  if (
    !Number.isFinite(
      usedCount
    ) ||
    usedCount < 0
  ) {
    return {
      valid: false,
      message:
        'Số lượt sử dụng voucher không hợp lệ.'
    };
  }

  if (
    usedCount >= quantity
  ) {
    return {
      valid: false,
      message:
        'Voucher đã hết lượt sử dụng.'
    };
  }

  // ----------------------------------------------------------
  // DISCOUNT
  // ----------------------------------------------------------

  const discountValue =
    Number(
      voucher.discountValue
    );

  if (
    !Number.isFinite(
      discountValue
    ) ||
    discountValue < 0
  ) {
    return {
      valid: false,
      message:
        'Giá trị giảm giá của voucher không hợp lệ.'
    };
  }

  return {
    valid: true,

    remainingQuantity:
      quantity - usedCount
  };
}

// ============================================================
// CALCULATE FIXED DISCOUNT
// ============================================================
//
// Voucher của hệ thống hiện tại:
//
// discountValue = số tiền giảm trực tiếp.
//
// Ví dụ:
//
// subtotal = 500000
// discountValue = 100000
//
// discount = 100000
// total = 400000
// ============================================================

function calculateVoucherDiscount(
  voucher,
  originalAmount
) {
  if (!voucher) {
    return 0;
  }

  const amount =
    toMoney(
      originalAmount
    );

  if (amount <= 0) {
    return 0;
  }

  const discountValue =
    toMoney(
      voucher.discountValue
    );

  return Math.max(
    0,
    Math.min(
      discountValue,
      amount
    )
  );
}

// ============================================================
// GENERIC DOCUMENT LOOKUP
// ============================================================

async function findDocumentByValue(
  Model,
  value,
  fields = []
) {
  const normalizedValue =
    normalizeId(value);

  if (!normalizedValue) {
    return null;
  }

  // ----------------------------------------------------------
  // FIND BY _id
  // ----------------------------------------------------------

  try {
    const document =
      await Model
        .findById(
          normalizedValue
        )
        .lean();

    if (document) {
      return document;
    }
  } catch (error) {
    // Ignore
  }

  // ----------------------------------------------------------
  // FIND BY CODE FIELDS
  // ----------------------------------------------------------

  for (const field of fields) {
    try {
      const query = {};

      query[field] =
        normalizedValue;

      const document =
        await Model
          .findOne(query)
          .lean();

      if (document) {
        return document;
      }
    } catch (error) {
      // Ignore
    }
  }

  return null;
}

// ============================================================
// FIND YARD
// ============================================================

async function findYardByValue(
  value
) {
  return findDocumentByValue(
    Yard,
    value,
    [
      'yardId',
      'code',
      'id'
    ]
  );
}

// ============================================================
// FIND AREA
// ============================================================

async function findAreaByValue(
  value
) {
  return findDocumentByValue(
    Area,
    value,
    [
      'areaId',
      'code',
      'id'
    ]
  );
}

// ============================================================
// FIND SUBFIELD
// ============================================================

async function findSubfieldByValue(
  value,
  yardValue = ''
) {
  const normalizedValue =
    normalizeId(value);

  if (!normalizedValue) {
    return null;
  }

  let subfield =
    await findDocumentByValue(
      Subfield,
      normalizedValue,
      [
        'subFieldId',
        'subfieldId',
        'code',
        'id'
      ]
    );

  if (subfield) {
    return subfield;
  }

  if (yardValue) {
    try {
      subfield =
        await Subfield
          .findOne({
            $or: [
              {
                yardId:
                  normalizeId(
                    yardValue
                  ),
                subFieldId:
                  normalizedValue
              },
              {
                yardId:
                  normalizeId(
                    yardValue
                  ),
                subfieldId:
                  normalizedValue
              },
              {
                yard:
                  normalizeId(
                    yardValue
                  ),
                subFieldId:
                  normalizedValue
              },
              {
                yard:
                  normalizeId(
                    yardValue
                  ),
                subfieldId:
                  normalizedValue
              }
            ]
          })
          .lean();

      if (subfield) {
        return subfield;
      }
    } catch (error) {
      // Ignore
    }
  }

  return null;
}

// ============================================================
// FIND TYPE YARD
// ============================================================

async function findTypeYardByValue(
  value
) {
  return findDocumentByValue(
    TypeYard,
    value,
    [
      'typeYardId',
      'code',
      'id'
    ]
  );
}

// ============================================================
// GET BOOKING YARD INFORMATION
// ============================================================

async function getBookingYardInformation(
  booking
) {
  if (!booking) {
    return {
      yard: null,
      area: null,
      subfield: null,
      typeYard: null
    };
  }

  const yardValue =
    normalizeId(
      booking.yard
    );

  const subfieldValue =
    normalizeId(
      booking.subFieldId ||
      booking.subfieldId ||
      booking.subField?._id ||
      booking.subfield?._id ||
      ''
    );

  const areaValue =
    normalizeId(
      booking.areaId ||
      booking.area?._id ||
      booking.area?.areaId ||
      booking.area?.code ||
      ''
    );

  const typeYardValue =
    normalizeId(
      booking.typeYardId ||
      booking.typeYard?._id ||
      booking.typeYard?.typeYardId ||
      booking.typeYard?.code ||
      ''
    );

  let yard = null;
  let area = null;
  let subfield = null;
  let typeYard = null;

  if (yardValue) {
    yard =
      await findYardByValue(
        yardValue
      );
  }

  if (areaValue) {
    area =
      await findAreaByValue(
        areaValue
      );
  }

  if (!area && yard) {
    const yardAreaValue =
      normalizeId(
        yard.areaId ||
        yard.areaCode ||
        (
          typeof yard.area === 'string'
            ? yard.area
            : ''
        ) ||
        yard.area?._id ||
        yard.area?.areaId ||
        yard.area?.code ||
        ''
      );

    if (yardAreaValue) {
      area =
        await findAreaByValue(
          yardAreaValue
        );
    }
  }

  if (
    !area &&
    booking.areaName
  ) {
    area = {
      _id:
        booking.areaId ||
        null,

      areaId:
        booking.areaId ||
        null,

      name:
        booking.areaName
    };
  }

  if (subfieldValue) {
    subfield =
      await findSubfieldByValue(
        subfieldValue,
        yardValue
      );
  }

  if (typeYardValue) {
    typeYard =
      await findTypeYardByValue(
        typeYardValue
      );
  }

  if (
    !yard &&
    booking.yardName
  ) {
    yard = {
      _id:
        yardValue ||
        null,

      yardId:
        yardValue ||
        null,

      name:
        booking.yardName
    };
  }

  if (
    !subfield &&
    booking.subFieldName
  ) {
    subfield = {
      _id:
        subfieldValue ||
        null,

      subFieldId:
        subfieldValue ||
        null,

      name:
        booking.subFieldName
    };
  }

  if (
    !typeYard &&
    booking.typeYardName
  ) {
    typeYard = {
      _id:
        typeYardValue ||
        null,

      typeYardId:
        typeYardValue ||
        null,

      name:
        booking.typeYardName
    };
  }

  return {
    yard,
    area,
    subfield,
    typeYard
  };
}

// ============================================================
// GET BOOKING YARD ID
// ============================================================

async function getBookingYardId(
  booking
) {
  const bookingYard =
    normalizeId(
      booking?.yard
    );

  if (bookingYard) {
    return bookingYard;
  }

  const {
    yard
  } =
    await getBookingYardInformation(
      booking
    );

  return normalizeId(
    yard?.yardId ||
    yard?.code ||
    yard?._id
  );
}

// ============================================================
// CANCEL EXPIRED BOOKING
// ============================================================

async function cancelExpiredBooking(
  booking
) {
  if (!booking) {
    return false;
  }

  const bookingStatus =
    normalizeBookingStatus(
      booking.status
    );

  if (
    bookingStatus !==
    BOOKING_STATUS.HOLDING
  ) {
    return false;
  }

  if (!booking.expiresAt) {
    return false;
  }

  const expiresAt =
    new Date(
      booking.expiresAt
    );

  if (
    Number.isNaN(
      expiresAt.getTime()
    )
  ) {
    return false;
  }

  if (
    expiresAt > new Date()
  ) {
    return false;
  }

  booking.status =
    BOOKING_STATUS.CANCELLED;

  if (!booking.payment) {
    booking.payment = {};
  }

  booking.payment.status =
    PAYMENT_STATUS.CANCELLED;

  booking.cancelledBy =
    'system';

  booking.cancellationReason =
    'Hết thời gian giữ sân.';

  booking.cancelledAt =
    new Date();

  booking.expiresAt =
    null;

  await booking.save();

  return true;
}

// ============================================================
// BUILD BOOKING RESPONSE
// ============================================================

function buildBookingResponse(
  booking,
  extra = {}
) {
  const payment =
    booking.payment || {};

  const bookingId =
    normalizeBookingId(
      booking._id
    );

  const bookingCode =
    normalizeBookingCode(
      booking.bookingCode
    );

  const status =
    normalizeBookingStatus(
      booking.status
    );

  const paymentStatus =
    normalizePaymentStatus(
      payment.status
    );

  const services =
    normalizeBookingServices(
      booking
    );

  const servicesTotal =
    getServicesTotal(
      booking
    );

  const subtotal =
    toMoney(
      booking.subtotal
    );

  const yardSubtotal =
    getYardSubtotal(
      booking,
      subtotal,
      servicesTotal
    );

  const discountAmount =
    toMoney(
      booking.discountAmount
    );

  const totalPrice =
    toMoney(
      booking.totalPrice
    );

  const paymentAmount =
    payment.amount !== null &&
    payment.amount !== undefined
      ? toMoney(payment.amount)
      : totalPrice;

  return {
    _id:
      bookingId,

    bookingId:
      bookingId,

    bookingCode:
      bookingCode,

    status:
      status,

    statusLabel:
      getBookingStatusLabel(
        status
      ),

    paymentStatus:
      paymentStatus,

    paymentStatusLabel:
      getPaymentStatusLabel(
        paymentStatus
      ),

    payment: {
      status:
        paymentStatus,

      method:
        payment.method ||
        null,

      transactionId:
        payment.transactionId ||
        null,

      transferContent:
        payment.transferContent ||
        payment.content ||
        null,

      billImage:
        payment.billImage ||
        payment.proofImage ||
        null,

      proofImage:
        payment.proofImage ||
        payment.billImage ||
        null,

      amount:
        paymentAmount,

      paidAt:
        payment.paidAt ||
        null
    },

    paymentMethod:
      payment.method ||
      null,

    transactionId:
      payment.transactionId ||
      null,

    transferContent:
      payment.transferContent ||
      payment.content ||
      null,

    billImage:
      payment.billImage ||
      payment.proofImage ||
      null,

    proofImage:
      payment.proofImage ||
      payment.billImage ||
      null,

    amount:
      paymentAmount,

    expiresAt:
      booking.expiresAt ||
      null,

    date:
      booking.date ||
      null,

    startTime:
      booking.startTime ||
      null,

    endTime:
      booking.endTime ||
      null,

    slots:
      Array.isArray(
        booking.slots
      )
        ? booking.slots
        : [],

    services,

    yardSubtotal,

    servicesTotal,

    subtotal,

    discountAmount,

    totalPrice,

    voucher:
      booking.voucher ||
      null,

    ...extra
  };
}

// ============================================================
// GET PAYMENT BOOKING
// ============================================================

async function getPaymentBooking(
  request,
  reply
) {
  try {
    const bookingCode =
      normalizeBookingCode(
        request.params?.bookingCode ||
        request.params?.id
      );

    if (
      !isValidBookingCode(
        bookingCode
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã booking không hợp lệ. Định dạng phải là BKC + 5 chữ số.'
      });
    }

    const userId =
      getUserId(request);

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message:
          'Bạn chưa đăng nhập.'
      });
    }

    const booking =
      await findBookingByCode(
        bookingCode,
        false
      );

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy booking.'
      });
    }

    if (
      !sameId(
        booking.customer,
        userId
      )
    ) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền truy cập booking này.'
      });
    }

    const wasExpired =
      await cancelExpiredBooking(
        booking
      );

    if (wasExpired) {
      const bookingData =
        buildBookingResponse(
          booking
        );

      return reply.code(410).send({
        success: false,

        message:
          'Booking đã hết thời gian giữ sân.',

        bookingId:
          bookingData.bookingId,

        bookingCode:
          bookingData.bookingCode,

        status:
          bookingData.status,

        paymentStatus:
          bookingData.paymentStatus,

        booking:
          bookingData
      });
    }

    const bookingStatus =
      normalizeBookingStatus(
        booking.status
      );

    const paymentStatus =
      normalizePaymentStatus(
        booking.payment?.status
      );

    if (
      ![
        BOOKING_STATUS.HOLDING,
        BOOKING_STATUS.PENDING_PAYMENT,
        BOOKING_STATUS.PAID
      ].includes(
        bookingStatus
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Booking hiện không thể thanh toán.',
        bookingId:
          normalizeBookingId(
            booking._id
          ),
        bookingCode:
          booking.bookingCode,
        status:
          bookingStatus,
        paymentStatus
      });
    }

    const {
      yard,
      area,
      subfield,
      typeYard
    } =
      await getBookingYardInformation(
        booking
      );

    let expiresAt =
      booking.expiresAt ||
      null;

    let remainingSeconds = 0;

    if (
      bookingStatus ===
        BOOKING_STATUS.HOLDING &&
      expiresAt
    ) {
      const expiresTime =
        new Date(
          expiresAt
        ).getTime();

      if (
        !Number.isNaN(
          expiresTime
        )
      ) {
        remainingSeconds =
          Math.max(
            0,
            Math.floor(
              (
                expiresTime -
                Date.now()
              ) / 1000
            )
          );
      }
    }

    const bookingData =
      buildBookingResponse(
        booking,
        {
          expiresAt,
          remainingSeconds
        }
      );

    return reply.send({
      success: true,

      bookingId:
        bookingData.bookingId,

      bookingCode:
        bookingData.bookingCode,

      status:
        bookingData.status,

      statusLabel:
        bookingData.statusLabel,

      paymentStatus:
        bookingData.paymentStatus,

      paymentStatusLabel:
        bookingData.paymentStatusLabel,

      paymentMethod:
        bookingData.paymentMethod,

      transactionId:
        bookingData.transactionId,

      expiresAt,

      remainingSeconds,

      services:
        bookingData.services,

      yardSubtotal:
        bookingData.yardSubtotal,

      servicesTotal:
        bookingData.servicesTotal,

      subtotal:
        bookingData.subtotal,

      discountAmount:
        bookingData.discountAmount,

      totalPrice:
        bookingData.totalPrice,

      booking:
        bookingData,

      yard:
        yard || null,

      area:
        area || null,

      subfield:
        subfield || null,

      typeYard:
        typeYard || null
    });

  } catch (error) {
    request.log.error(
      error,
      'Lỗi lấy thông tin booking thanh toán'
    );

    return reply.code(500).send({
      success: false,

      message:
        'Lỗi máy chủ khi lấy thông tin thanh toán.',

      error:
        process.env.NODE_ENV ===
        'development'
          ? error.message
          : undefined
    });
  }
}

// ============================================================
// VALIDATE VOUCHER
// ============================================================
//
// Đây chỉ là kiểm tra.
// KHÔNG:
// - tăng usedCount
// - giảm quantity
// - isUsed = true
//
// ============================================================

async function validateVoucher(
  request,
  reply
) {
  try {
    const bookingCode =
      normalizeBookingCode(
        request.params?.bookingCode ||
        request.params?.id
      );

    if (
      !isValidBookingCode(
        bookingCode
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã booking không hợp lệ.'
      });
    }

    const userId =
      getUserId(request);

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message:
          'Bạn chưa đăng nhập.'
      });
    }

    const booking =
      await findBookingByCode(
        bookingCode,
        false
      );

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy booking.'
      });
    }

    if (
      !sameId(
        booking.customer,
        userId
      )
    ) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền sử dụng booking này.'
      });
    }

    const wasExpired =
      await cancelExpiredBooking(
        booking
      );

    if (wasExpired) {
      return reply.code(410).send({
        success: false,
        message:
          'Booking đã hết thời gian giữ sân.'
      });
    }

    const bookingStatus =
      normalizeBookingStatus(
        booking.status
      );

    const paymentStatus =
      normalizePaymentStatus(
        booking.payment?.status
      );

    const canUseVoucher =
      bookingStatus ===
        BOOKING_STATUS.HOLDING ||
      (
        bookingStatus ===
          BOOKING_STATUS.PENDING_PAYMENT &&
        paymentStatus ===
          PAYMENT_STATUS.HOLDING
      );

    if (!canUseVoucher) {
      return reply.code(400).send({
        success: false,
        message:
          'Booking hiện không thể áp dụng voucher.'
      });
    }

    const body =
      request.body || {};

    const voucherCode =
      getVoucherCode(
        body
      );

    if (!voucherCode) {
      return reply.code(400).send({
        success: false,
        message:
          'Vui lòng nhập mã voucher.'
      });
    }

    const voucher =
      await Voucher.findOne({
        code:
          voucherCode
      });

    if (!voucher) {
      return reply.code(404).send({
        success: false,
        message:
          'Voucher không tồn tại.'
      });
    }

    const validation =
      validateVoucherData(
        voucher
      );

    if (!validation.valid) {
      return reply.code(400).send({
        success: false,
        message:
          validation.message
      });
    }

    // --------------------------------------------------------
    // VOUCHER PHẢI THUỘC ĐÚNG SÂN
    // --------------------------------------------------------

    const bookingYardId =
      await getBookingYardId(
        booking
      );

    if (
      !sameId(
        voucher.yardId,
        bookingYardId
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Voucher không áp dụng cho sân này.'
      });
    }

    // --------------------------------------------------------
    // USER PHẢI ĐƯỢC GÁN VOUCHER
    // --------------------------------------------------------

    const userVoucher =
      await UserVoucher.findOne({
        userId:
          userId,

        voucherId:
          normalizeId(
            voucher._id
          )
      }).lean();

    if (!userVoucher) {
      return reply.code(400).send({
        success: false,
        message:
          'Voucher này chưa được lưu vào tài khoản của bạn.'
      });
    }

    if (userVoucher.isUsed) {
      return reply.code(400).send({
        success: false,
        message:
          'Voucher này đã được sử dụng.'
      });
    }

    // --------------------------------------------------------
    // DISCOUNT (tính trên subtotal = yardSubtotal + servicesTotal)
    // --------------------------------------------------------

    const services =
      normalizeBookingServices(
        booking
      );

    const servicesTotal =
      getServicesTotal(
        booking
      );

    const originalAmount =
      toMoney(
        booking.subtotal
      );

    const yardSubtotal =
      getYardSubtotal(
        booking,
        originalAmount,
        servicesTotal
      );

    if (originalAmount <= 0) {
      return reply.code(400).send({
        success: false,
        message:
          'Không xác định được giá trị booking.'
      });
    }

    const discount =
      calculateVoucherDiscount(
        voucher,
        originalAmount
      );

    const finalAmount =
      Math.max(
        0,
        originalAmount -
          discount
      );

    return reply.send({
      success: true,

      message:
        'Áp dụng voucher thành công.',

      voucher: {
        _id:
          normalizeId(
            voucher._id
          ),

        code:
          voucher.code,

        yardId:
          voucher.yardId,

        discountValue:
          toMoney(
            voucher.discountValue
          ),

        discount:
          discount,

        remainingQuantity:
          validation.remainingQuantity,

        userVoucherId:
          normalizeId(
            userVoucher._id
          )
      },

      booking: {
        _id:
          normalizeBookingId(
            booking._id
          ),

        bookingId:
          normalizeBookingId(
            booking._id
          ),

        bookingCode:
          booking.bookingCode,

        services,

        yardSubtotal,

        servicesTotal,

        subtotal:
          originalAmount,

        discountAmount:
          discount,

        totalPrice:
          finalAmount,

        voucher:
          voucher.code,

        voucherId:
          normalizeId(
            voucher._id
          ),

        userVoucherId:
          normalizeId(
            userVoucher._id
          )
      }
    });

  } catch (error) {
    request.log.error(
      error,
      'Lỗi validate voucher'
    );

    return reply.code(500).send({
      success: false,

      message:
        'Lỗi máy chủ khi kiểm tra voucher.',

      error:
        process.env.NODE_ENV ===
        'development'
          ? error.message
          : undefined
    });
  }
}

// ============================================================
// SUBMIT PAYMENT
// ============================================================
//
// holding
//     ↓
// pending_payment
//
// QUAN TRỌNG:
// submitPayment KHÔNG tiêu voucher.
//
// Không:
//   usedCount += 1
//   isUsed = true
//
// Chỉ lưu voucher vào booking.
// ============================================================

async function submitPayment(
  request,
  reply
) {
  try {
    const bookingCode =
      normalizeBookingCode(
        request.params?.bookingCode ||
        request.params?.id
      );

    if (
      !isValidBookingCode(
        bookingCode
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã booking không hợp lệ.'
      });
    }

    const userId =
      getUserId(request);

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message:
          'Bạn chưa đăng nhập.'
      });
    }

    const booking =
      await findBookingByCode(
        bookingCode,
        false
      );

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy booking.'
      });
    }

    if (
      !sameId(
        booking.customer,
        userId
      )
    ) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền thanh toán booking này.'
      });
    }

    const bookingStatus =
      normalizeBookingStatus(
        booking.status
      );

    const paymentStatus =
      normalizePaymentStatus(
        booking.payment?.status
      );

    // --------------------------------------------------------
    // CHECK EXPIRED
    // --------------------------------------------------------

    if (
      bookingStatus ===
        BOOKING_STATUS.HOLDING &&
      booking.expiresAt
    ) {
      const expiresAt =
        new Date(
          booking.expiresAt
        );

      if (
        !Number.isNaN(
          expiresAt.getTime()
        ) &&
        expiresAt <= new Date()
      ) {
        await cancelExpiredBooking(
          booking
        );

        return reply.code(410).send({
          success: false,
          message:
            'Booking đã hết thời gian giữ sân.'
        });
      }
    }

    // --------------------------------------------------------
    // CAN SUBMIT
    // --------------------------------------------------------

    const canSubmit =
      bookingStatus ===
        BOOKING_STATUS.HOLDING ||
      (
        bookingStatus ===
          BOOKING_STATUS.PENDING_PAYMENT &&
        paymentStatus ===
          PAYMENT_STATUS.HOLDING
      );

    if (!canSubmit) {
      if (
        bookingStatus ===
          BOOKING_STATUS.PENDING_PAYMENT &&
        paymentStatus ===
          PAYMENT_STATUS.PENDING_PAYMENT
      ) {
        return reply.code(400).send({
          success: false,
          message:
            'Booking đã được gửi thanh toán và đang chờ duyệt.'
        });
      }

      if (
        bookingStatus ===
          BOOKING_STATUS.PAID ||
        paymentStatus ===
          PAYMENT_STATUS.PAID
      ) {
        return reply.code(400).send({
          success: false,
          message:
            'Booking này đã được thanh toán.'
        });
      }

      if (
        bookingStatus ===
          BOOKING_STATUS.CANCELLED ||
        paymentStatus ===
          PAYMENT_STATUS.CANCELLED
      ) {
        return reply.code(400).send({
          success: false,
          message:
            'Booking này đã bị hủy.'
        });
      }

      return reply.code(400).send({
        success: false,
        message:
          'Booking hiện không thể thanh toán.'
      });
    }

    const body =
      request.body || {};

    // --------------------------------------------------------
    // PAYMENT METHOD
    // --------------------------------------------------------

    const paymentMethod =
      normalizeId(
        body.paymentMethod ||
        body.method ||
        'bank_transfer'
      ).toLowerCase();

    if (
      !PAYMENT_METHODS.includes(
        paymentMethod
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Phương thức thanh toán không hợp lệ.'
      });
    }

    // --------------------------------------------------------
    // BILL
    // --------------------------------------------------------

    const transactionId =
      normalizeId(
        body.transactionId ||
        body.paymentReference ||
        body.reference ||
        body.transactionCode ||
        ''
      );

    const transferContent =
      normalizeId(
        body.transferContent ||
        body.content ||
        ''
      );

    const billImage =
      normalizeId(
        body.billImage ||
        body.proofImage ||
        ''
      );

    // --------------------------------------------------------
    // BILL IMAGE REQUIRED
    // --------------------------------------------------------

    if (!billImage) {
      return reply.code(400).send({
        success: false,
        message:
          'Vui lòng tải ảnh bill thanh toán.'
      });
    }

    // --------------------------------------------------------
    // ORIGINAL AMOUNT (subtotal đã bao gồm dịch vụ)
    // --------------------------------------------------------

    const servicesTotal =
      getServicesTotal(
        booking
      );

    const originalAmount =
      toMoney(
        booking.subtotal
      );

    const yardSubtotal =
      getYardSubtotal(
        booking,
        originalAmount,
        servicesTotal
      );

    if (originalAmount <= 0) {
      return reply.code(400).send({
        success: false,
        message:
          'Giá trị booking không hợp lệ.'
      });
    }

    // --------------------------------------------------------
    // VOUCHER
    // --------------------------------------------------------

    const voucherCode =
      getVoucherCode(
        body
      );

    let voucher = null;
    let userVoucher = null;
    let discount = 0;

    if (voucherCode) {
      voucher =
        await Voucher.findOne({
          code:
            voucherCode
        });

      if (!voucher) {
        return reply.code(404).send({
          success: false,
          message:
            'Voucher không tồn tại.'
        });
      }

      const validation =
        validateVoucherData(
          voucher
        );

      if (!validation.valid) {
        return reply.code(400).send({
          success: false,
          message:
            validation.message
        });
      }

      // ------------------------------------------------------
      // CHECK YARD
      // ------------------------------------------------------

      const bookingYardId =
        await getBookingYardId(
          booking
        );

      if (
        !sameId(
          voucher.yardId,
          bookingYardId
        )
      ) {
        return reply.code(400).send({
          success: false,
          message:
            'Voucher không áp dụng cho sân này.'
        });
      }

      // ------------------------------------------------------
      // CHECK USER VOUCHER
      // ------------------------------------------------------

      userVoucher =
        await UserVoucher.findOne({
          userId:
            userId,

          voucherId:
            normalizeId(
              voucher._id
            )
        });

      if (!userVoucher) {
        return reply.code(400).send({
          success: false,
          message:
            'Voucher này chưa được lưu vào tài khoản của bạn.'
        });
      }

      if (userVoucher.isUsed) {
        return reply.code(400).send({
          success: false,
          message:
            'Voucher này đã được sử dụng.'
        });
      }

      discount =
        calculateVoucherDiscount(
          voucher,
          originalAmount
        );
    }

    // --------------------------------------------------------
    // FINAL AMOUNT
    // --------------------------------------------------------

    const total =
      Math.max(
        0,
        originalAmount -
          discount
      );

    // --------------------------------------------------------
    // UPDATE BOOKING MONEY
    // --------------------------------------------------------

    booking.servicesTotal =
      servicesTotal;

    booking.yardSubtotal =
      yardSubtotal;

    booking.subtotal =
      originalAmount;

    booking.discountAmount =
      discount;

    booking.totalPrice =
      total;

    // --------------------------------------------------------
    // VOUCHER SNAPSHOT
    // --------------------------------------------------------
    //
    // Không tiêu voucher ở đây.
    //
    // Chỉ lưu thông tin voucher vào booking.
    // --------------------------------------------------------

    if (voucher) {
      booking.voucher =
        voucher.code;

      // Nếu schema Booking của bạn
      // có voucherId thì lưu luôn.
      if (
        Object.prototype.hasOwnProperty
          .call(
            booking,
            'voucherId'
          )
      ) {
        booking.voucherId =
          normalizeId(
            voucher._id
          );
      }

      // Nếu schema Booking có
      // userVoucherId thì lưu luôn.
      if (
        Object.prototype.hasOwnProperty
          .call(
            booking,
            'userVoucherId'
          )
      ) {
        booking.userVoucherId =
          normalizeId(
            userVoucher._id
          );
      }
    } else {
      booking.voucher =
        null;
    }

    // --------------------------------------------------------
    // PAYMENT
    // --------------------------------------------------------

    if (!booking.payment) {
      booking.payment = {};
    }

    booking.payment.status =
      PAYMENT_STATUS.PENDING_PAYMENT;

    booking.payment.method =
      paymentMethod;

    booking.payment.transactionId =
      transactionId ||
      null;

    booking.payment.transferContent =
      transferContent ||
      null;

    booking.payment.amount =
      total;

    booking.payment.billImage =
      billImage;

    booking.payment.proofImage =
      billImage;

    // --------------------------------------------------------
    // BOOKING STATUS
    // --------------------------------------------------------

    booking.status =
      BOOKING_STATUS.PENDING_PAYMENT;

    // Không countdown sau khi
    // khách đã gửi bill.
    booking.expiresAt =
      null;

    // --------------------------------------------------------
    // SAVE
    // --------------------------------------------------------

    await booking.save();

    // --------------------------------------------------------
    // RESPONSE
    // --------------------------------------------------------

    const bookingData =
      buildBookingResponse(
        booking
      );

    return reply.send({
      success: true,

      message:
        'Gửi thanh toán thành công. Vui lòng chờ duyệt.',

      booking:
        bookingData,

      bookingId:
        bookingData.bookingId,

      bookingCode:
        bookingData.bookingCode,

      status:
        bookingData.status,

      paymentStatus:
        bookingData.paymentStatus,

      paymentMethod:
        bookingData.paymentMethod,

      transactionId:
        bookingData.transactionId,

      services:
        bookingData.services,

      yardSubtotal:
        bookingData.yardSubtotal,

      servicesTotal:
        bookingData.servicesTotal,

      subtotal:
        bookingData.subtotal,

      discountAmount:
        bookingData.discountAmount,

      totalPrice:
        bookingData.totalPrice,

      amount:
        bookingData.amount,

      voucher:
        bookingData.voucher
    });

  } catch (error) {
    request.log.error(
      error,
      'Lỗi submit payment'
    );

    return reply.code(500).send({
      success: false,

      message:
        'Lỗi máy chủ khi gửi thanh toán.',

      error:
        process.env.NODE_ENV ===
        'development'
          ? error.message
          : undefined
    });
  }
}

// ============================================================
// CONSUME VOUCHER
// ============================================================
//
// CHỈ gọi khi booking chuyển sang PAID.
//
// Quy trình:
//
// UserVoucher.isUsed = false
//          ↓
// UserVoucher.isUsed = true
//
// Voucher.usedCount += 1
//
// quantity KHÔNG giảm.
//
// ============================================================

async function consumeVoucherForPaidBooking(
  booking
) {
  const voucherCode =
    normalizeId(
      booking?.voucher
    ).toUpperCase();

  if (!voucherCode) {
    return {
      consumed: false,
      reason:
        'Booking không sử dụng voucher.'
    };
  }

  const customerId =
    normalizeId(
      booking.customer
    );

  if (!customerId) {
    throw new Error(
      'Booking không có customer.'
    );
  }

  const voucher =
    await Voucher.findOne({
      code:
        voucherCode
    });

  if (!voucher) {
    throw new Error(
      'Không tìm thấy voucher của booking.'
    );
  }

  // ----------------------------------------------------------
  // VALIDATE VOUCHER
  // ----------------------------------------------------------

  const validation =
    validateVoucherData(
      voucher
    );

  if (!validation.valid) {
    throw new Error(
      validation.message
    );
  }

  // ----------------------------------------------------------
  // TÌM USER VOUCHER
  // ----------------------------------------------------------

  const userVoucher =
    await UserVoucher.findOne({
      userId:
        customerId,

      voucherId:
        normalizeId(
          voucher._id
        )
    });

  if (!userVoucher) {
    throw new Error(
      'Không tìm thấy voucher đã lưu của khách hàng.'
    );
  }

  // ----------------------------------------------------------
  // NẾU ĐÃ DÙNG
  // ----------------------------------------------------------

  if (userVoucher.isUsed) {
    return {
      consumed: false,
      alreadyUsed: true,

      voucherId:
        normalizeId(
          voucher._id
        ),

      userVoucherId:
        normalizeId(
          userVoucher._id
        )
    };
  }

  // ----------------------------------------------------------
  // ATOMIC USER VOUCHER
  // ----------------------------------------------------------

  const usedUserVoucher =
    await UserVoucher.findOneAndUpdate(
      {
        _id:
          userVoucher._id,

        userId:
          customerId,

        isUsed:
          false
      },
      {
        $set: {
          isUsed:
            true
        }
      },
      {
        new: true
      }
    );

  if (!usedUserVoucher) {
    throw new Error(
      'Voucher đã được sử dụng hoặc không còn khả dụng.'
    );
  }

  // ----------------------------------------------------------
  // ATOMIC VOUCHER USED COUNT
  // ----------------------------------------------------------

  const updatedVoucher =
    await Voucher.findOneAndUpdate(
      {
        _id:
          voucher._id,

        $expr: {
          $lt: [
            '$usedCount',
            '$quantity'
          ]
        }
      },
      {
        $inc: {
          usedCount:
            1
        }
      },
      {
        new: true
      }
    );

  // ----------------------------------------------------------
  // ROLLBACK USER VOUCHER NẾU
  // USED COUNT KHÔNG TĂNG ĐƯỢC
  // ----------------------------------------------------------

  if (!updatedVoucher) {
    await UserVoucher.updateOne(
      {
        _id:
          userVoucher._id,

        userId:
          customerId
      },
      {
        $set: {
          isUsed:
            false
        }
      }
    );

    throw new Error(
      'Voucher đã hết lượt sử dụng.'
    );
  }

  return {
    consumed: true,

    voucherId:
      normalizeId(
        updatedVoucher._id
      ),

    voucherCode:
      updatedVoucher.code,

    userVoucherId:
      normalizeId(
        usedUserVoucher._id
      ),

    usedCount:
      updatedVoucher.usedCount,

    quantity:
      updatedVoucher.quantity
  };
}

// ============================================================
// APPROVE PAYMENT
// ============================================================
//
// OWNER DUYỆT BILL:
//
// pending_payment
//       ↓
//      paid
//
// payment.pending_payment
//       ↓
//      paid
//
// Sau khi paid thành công:
//
// UserVoucher.isUsed = true
// Voucher.usedCount += 1
//
// ============================================================

async function approvePayment(
  request,
  reply
) {
  try {
    const ownerId =
      getUserId(request);

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message:
          'Bạn chưa đăng nhập.'
      });
    }

    const bookingCode =
      normalizeBookingCode(
        request.params?.bookingCode ||
        request.params?.id
      );

    if (
      !isValidBookingCode(
        bookingCode
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã booking không hợp lệ.'
      });
    }

    const booking =
      await findBookingByCode(
        bookingCode,
        false
      );

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy booking.'
      });
    }

    const bookingStatus =
      normalizeBookingStatus(
        booking.status
      );

    const paymentStatus =
      normalizePaymentStatus(
        booking.payment?.status
      );

    // --------------------------------------------------------
    // ĐÃ PAID
    // --------------------------------------------------------

    if (
      bookingStatus ===
        BOOKING_STATUS.PAID &&
      paymentStatus ===
        PAYMENT_STATUS.PAID
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Booking này đã được duyệt thanh toán.'
      });
    }

    // --------------------------------------------------------
    // PHẢI ĐANG CHỜ DUYỆT
    // --------------------------------------------------------

    if (
      bookingStatus !==
        BOOKING_STATUS.PENDING_PAYMENT ||
      paymentStatus !==
        PAYMENT_STATUS.PENDING_PAYMENT
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Booking không ở trạng thái chờ duyệt thanh toán.'
      });
    }

    // --------------------------------------------------------
    // LẤY SÂN
    // --------------------------------------------------------

    const {
      yard
    } =
      await getBookingYardInformation(
        booking
      );

    if (!yard) {
      return reply.code(400).send({
        success: false,
        message:
          'Không xác định được sân của booking.'
      });
    }

    // --------------------------------------------------------
    // KIỂM TRA OWNER
    // --------------------------------------------------------

    const yardOwnerId =
      normalizeId(
        yard.ownerId ||
        yard.owner ||
        yard.owner?._id
      );

    if (
      yardOwnerId &&
      !sameId(
        yardOwnerId,
        ownerId
      )
    ) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền duyệt booking của sân này.'
      });
    }

    // --------------------------------------------------------
    // BILL
    // --------------------------------------------------------

    const billImage =
      normalizeId(
        booking.payment?.billImage ||
        booking.payment?.proofImage ||
        ''
      );

    if (!billImage) {
      return reply.code(400).send({
        success: false,
        message:
          'Booking chưa có ảnh bill thanh toán.'
      });
    }

    // --------------------------------------------------------
    // MARK PAID
    // --------------------------------------------------------

    booking.status =
      BOOKING_STATUS.PAID;

    if (!booking.payment) {
      booking.payment = {};
    }

    booking.payment.status =
      PAYMENT_STATUS.PAID;

    booking.payment.paidAt =
      new Date();

    // Không còn countdown.
    booking.expiresAt =
      null;

    // --------------------------------------------------------
    // SAVE BOOKING TRƯỚC
    // --------------------------------------------------------

    await booking.save();

    // --------------------------------------------------------
    // CONSUME VOUCHER
    // --------------------------------------------------------

    let voucherResult = {
      consumed: false,
      reason:
        'Booking không sử dụng voucher.'
    };

    try {
      voucherResult =
        await consumeVoucherForPaidBooking(
          booking
        );
    } catch (voucherError) {
      request.log.error(
        voucherError,
        'Lỗi tiêu voucher khi duyệt payment'
      );

      // Booking đã paid nhưng voucher
      // chưa thể tiêu.
      //
      // Trả lỗi để phát hiện ngay,
      // không âm thầm bỏ qua.
      return reply.code(500).send({
        success: false,

        message:
          'Booking đã chuyển sang paid nhưng không thể cập nhật voucher.',

        bookingId:
          normalizeBookingId(
            booking._id
          ),

        bookingCode:
          booking.bookingCode,

        error:
          process.env.NODE_ENV ===
          'development'
            ? voucherError.message
            : undefined
      });
    }

    // --------------------------------------------------------
    // RESPONSE
    // --------------------------------------------------------

    const bookingData =
      buildBookingResponse(
        booking
      );

    return reply.send({
      success: true,

      message:
        'Duyệt thanh toán thành công.',

      booking:
        bookingData,

      bookingId:
        bookingData.bookingId,

      bookingCode:
        bookingData.bookingCode,

      status:
        bookingData.status,

      paymentStatus:
        bookingData.paymentStatus,

      paymentMethod:
        bookingData.paymentMethod,

      transactionId:
        bookingData.transactionId,

      services:
        bookingData.services,

      yardSubtotal:
        bookingData.yardSubtotal,

      servicesTotal:
        bookingData.servicesTotal,

      subtotal:
        bookingData.subtotal,

      discountAmount:
        bookingData.discountAmount,

      totalPrice:
        bookingData.totalPrice,

      amount:
        bookingData.amount,

      voucher:
        bookingData.voucher,

      voucherResult
    });

  } catch (error) {
    request.log.error(
      error,
      'Lỗi approve payment'
    );

    return reply.code(500).send({
      success: false,

      message:
        'Lỗi máy chủ khi duyệt thanh toán.',

      error:
        process.env.NODE_ENV ===
        'development'
          ? error.message
          : undefined
    });
  }
}

// ============================================================
// GET CUSTOMER BOOKING STATUS
// ============================================================

async function getCustomerBookingStatus(
  request,
  reply
) {
  try {
    const bookingCode =
      normalizeBookingCode(
        request.params?.bookingCode ||
        request.params?.id
      );

    if (
      !isValidBookingCode(
        bookingCode
      )
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã booking không hợp lệ.'
      });
    }

    const userId =
      getUserId(request);

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message:
          'Bạn chưa đăng nhập.'
      });
    }

    const booking =
      await findBookingByCode(
        bookingCode,
        false
      );

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy booking.'
      });
    }

    if (
      !sameId(
        booking.customer,
        userId
      )
    ) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền xem booking này.'
      });
    }

    const wasExpired =
      await cancelExpiredBooking(
        booking
      );

    if (wasExpired) {
      const bookingData =
        buildBookingResponse(
          booking,
          {
            expiresAt: null,
            remainingSeconds: 0
          }
        );

      return reply.send({
        success: true,

        bookingId:
          bookingData.bookingId,

        bookingCode:
          bookingData.bookingCode,

        status:
          bookingData.status,

        statusLabel:
          bookingData.statusLabel,

        paymentStatus:
          bookingData.paymentStatus,

        paymentStatusLabel:
          bookingData.paymentStatusLabel,

        expiresAt:
          null,

        remainingSeconds:
          0,

        services:
          bookingData.services,

        yardSubtotal:
          bookingData.yardSubtotal,

        servicesTotal:
          bookingData.servicesTotal,

        subtotal:
          bookingData.subtotal,

        discountAmount:
          bookingData.discountAmount,

        totalPrice:
          bookingData.totalPrice,

        amount:
          bookingData.amount,

        booking:
          bookingData
      });
    }

    const bookingStatus =
      normalizeBookingStatus(
        booking.status
      );

    let expiresAt =
      booking.expiresAt ||
      null;

    let remainingSeconds = 0;

    if (
      bookingStatus ===
        BOOKING_STATUS.HOLDING &&
      expiresAt
    ) {
      const expiresTime =
        new Date(
          expiresAt
        ).getTime();

      if (
        !Number.isNaN(
          expiresTime
        )
      ) {
        remainingSeconds =
          Math.max(
            0,
            Math.floor(
              (
                expiresTime -
                Date.now()
              ) / 1000
            )
          );
      }
    }

    if (
      bookingStatus ===
        BOOKING_STATUS.HOLDING &&
      expiresAt &&
      remainingSeconds <= 0
    ) {
      await cancelExpiredBooking(
        booking
      );

      const cancelledData =
        buildBookingResponse(
          booking,
          {
            expiresAt: null,
            remainingSeconds: 0
          }
        );

      return reply.send({
        success: true,

        bookingId:
          cancelledData.bookingId,

        bookingCode:
          cancelledData.bookingCode,

        status:
          cancelledData.status,

        statusLabel:
          cancelledData.statusLabel,

        paymentStatus:
          cancelledData.paymentStatus,

        paymentStatusLabel:
          cancelledData.paymentStatusLabel,

        expiresAt:
          null,

        remainingSeconds:
          0,

        services:
          cancelledData.services,

        yardSubtotal:
          cancelledData.yardSubtotal,

        servicesTotal:
          cancelledData.servicesTotal,

        subtotal:
          cancelledData.subtotal,

        discountAmount:
          cancelledData.discountAmount,

        totalPrice:
          cancelledData.totalPrice,

        amount:
          cancelledData.amount,

        booking:
          cancelledData
      });
    }

    const bookingData =
      buildBookingResponse(
        booking,
        {
          expiresAt,
          remainingSeconds
        }
      );

    return reply.send({
      success: true,

      bookingId:
        bookingData.bookingId,

      bookingCode:
        bookingData.bookingCode,

      status:
        bookingData.status,

      statusLabel:
        bookingData.statusLabel,

      paymentStatus:
        bookingData.paymentStatus,

      paymentStatusLabel:
        bookingData.paymentStatusLabel,

      paymentMethod:
        bookingData.paymentMethod,

      transactionId:
        bookingData.transactionId,

      expiresAt,

      remainingSeconds,

      date:
        bookingData.date,

      startTime:
        bookingData.startTime,

      endTime:
        bookingData.endTime,

      slots:
        bookingData.slots,

      services:
        bookingData.services,

      yardSubtotal:
        bookingData.yardSubtotal,

      servicesTotal:
        bookingData.servicesTotal,

      subtotal:
        bookingData.subtotal,

      discountAmount:
        bookingData.discountAmount,

      totalPrice:
        bookingData.totalPrice,

      amount:
        bookingData.amount,

      voucher:
        bookingData.voucher,

      booking:
        bookingData
    });

  } catch (error) {
    request.log.error(
      error,
      'Lỗi lấy trạng thái booking'
    );

    return reply.code(500).send({
      success: false,

      message:
        'Lỗi máy chủ khi lấy trạng thái booking.',

      error:
        process.env.NODE_ENV ===
        'development'
          ? error.message
          : undefined
    });
  }
}

// ============================================================
// EXPORT
// ============================================================

module.exports = {
  getPaymentBooking,
  validateVoucher,
  submitPayment,
  approvePayment,
  getCustomerBookingStatus,
  consumeVoucherForPaidBooking
};