const paymentController = require('./payment.controller');
const Booking = require('../models/booking.model');
const Yard = require('../models/yard.model');
const User = require('../models/user.model');

const {
  makeBookingLocksPermanent,
  releaseBookingLocks
} = require('../service/booking-lock.service');

const BOOKING_STATUS = Object.freeze({
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
});

const PAYMENT_STATUS = Object.freeze({
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
});

const BOOKING_ID_REGEX = /^BK\d{3,}$/;
const BOOKING_CODE_REGEX = /^BKC\d{5}$/;
const CUSTOMER_ID_REGEX = /^KH\d{3,}$/;

const DATE_REGEX = /^\d{2}\/\d{2}\/\d{4}$/;

/*

* Chỉ dùng khi frontend/API gửi YYYY-MM-DD.
* Controller sẽ chuyển về DD/MM/YYYY.
  */
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/* =========================================================

* BASIC HELPERS
* ======================================================= */

function safeString(value, fallback = '') {
  if (value === undefined || value === null) {
    return fallback;
  }

  return String(value).trim();
}

function normalizeAddress(value) {
  if (!value) {
    return '';
  }

  if (typeof value === 'string') {
    return value.trim();
  }

  if (typeof value === 'object') {
    const parts = [
      value.address,
      value.street,
      value.ward,
      value.district,
      value.city
    ];

    return parts
      .filter(Boolean)
      .map(part => String(part).trim())
      .filter(Boolean)
      .join(', ');
  }

  return safeString(value);
}

function getOwnerId(request) {
  const sources = [
    request?.user,
    request?.auth
  ];

  for (const source of sources) {
    if (!source) continue;

    const value =
      source._id ??
      source.userId ??
      source.id;

    if (value !== undefined && value !== null) {
      return safeString(value);
    }

  }

  return '';
}

function getOwnerQuery(ownerId) {
  return {
    ownerId: safeString(ownerId)
  };
}

async function getOwnerYards(ownerId) {
  if (!ownerId) {
    return [];
  }

  return Yard.find(
    getOwnerQuery(ownerId)
  )
    .select(
      '_id name location image priceMorning priceEvening status areaId categoryId'
    )
    .lean();
}

function formatMoney(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 0;
  }

  return number;
}

function formatDate(value) {
  if (!value) {
    return '';
  }

  if (typeof value === 'string' && DATE_REGEX.test(value.trim())) {
    return value.trim();
  }

  if (typeof value === 'string' && ISO_DATE_REGEX.test(value.trim())) {
    const [year, month, day] = value.trim().split('-');

    return `${day}/${month}/${year}`;

  }

  /*
  
  * Nếu là Date
    */
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const day = String(value.getDate()).padStart(2, '0');
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const year = value.getFullYear();

    return `${day}/${month}/${year}`;

  }

  /*
  
  * Nếu Mongoose trả object Date/string có thể parse được
    */
  const parsed = new Date(value);

  if (!Number.isNaN(parsed.getTime())) {
    const day = String(parsed.getDate()).padStart(2, '0');
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const year = parsed.getFullYear();

    return `${day}/${month}/${year}`;

  }

  return safeString(value);
}

/**

* Chuẩn hóa date filter.
*
* Nhận:
* * DD/MM/YYYY
* * YYYY-MM-DD
    */
function normalizeDateFilter(value) {
  const date = safeString(value);

  if (!date) {
    return '';
  }

  if (DATE_REGEX.test(date)) {
    return date;
  }

  if (ISO_DATE_REGEX.test(date)) {
    return formatDate(date);
  }

  return '';
}

/* =========================================================

* ID NORMALIZATION
* ======================================================= */

function normalizeBookingId(value) {
  const id = safeString(value).toUpperCase();

  if (!id || !BOOKING_ID_REGEX.test(id)) {
    return '';
  }

  return id;
}

function normalizeBookingCode(value) {
  const code = safeString(value).toUpperCase();

  if (!code || !BOOKING_CODE_REGEX.test(code)) {
    return '';
  }

  return code;
}

async function getCustomerMap(bookings = []) {
  const customerIds = new Set();

  for (const booking of bookings) {
    const customer = safeString(booking?.customer);

    if (!customer) {
      continue;
    }

    customerIds.add(customer);

  }

  if (customerIds.size === 0) {
    return new Map();
  }

  const values = [...customerIds];

  const orConditions = [];

  for (const value of values) {
    orConditions.push({
      _id: value
    });

    orConditions.push({
      userId: value
    });

  }

  const users = await User.find({
    $or: orConditions
  })
    .select('_id userId name email phone role')
    .lean();

  const map = new Map();

  for (const user of users) {
    const customerId = safeString(user.userId);
    const mongoId = safeString(user._id);

    if (customerId) {
      map.set(customerId, user);
    }

    if (mongoId) {
      map.set(mongoId, user);
    }

  }

  return map;
}

/* =========================================================

* STATUS HELPERS
* ======================================================= */

function getStatusLabel(status) {
  switch (status) {
    case BOOKING_STATUS.HOLDING:
      return 'Đang giữ sân';

    case BOOKING_STATUS.PENDING_PAYMENT:
      return 'Chờ xác nhận thanh toán';

    case BOOKING_STATUS.PAID:
      return 'Đã thanh toán';

    case BOOKING_STATUS.CANCELLED:
      return 'Đã hủy';

    default:
      return safeString(status, 'Không xác định');

  }
}

function getStatusClass(status) {
  switch (status) {
    case BOOKING_STATUS.HOLDING:
      return 'status-holding';

    case BOOKING_STATUS.PENDING_PAYMENT:
      return 'status-pending-payment';

    case BOOKING_STATUS.PAID:
      return 'status-paid';

    case BOOKING_STATUS.CANCELLED:
      return 'status-cancelled';

    default:
      return 'status-unknown';

  }
}

function getPaymentStatusLabel(status) {
  switch (status) {
    case PAYMENT_STATUS.HOLDING:
      return 'Đang giữ';

    case PAYMENT_STATUS.PENDING_PAYMENT:
      return 'Chờ duyệt thanh toán';

    case PAYMENT_STATUS.PAID:
      return 'Đã thanh toán';

    case PAYMENT_STATUS.CANCELLED:
      return 'Đã hủy';

    default:
      return safeString(status, 'Không xác định');

  }
}

function getPaymentStatusClass(status) {
  switch (status) {
    case PAYMENT_STATUS.HOLDING:
      return 'payment-holding';

    case PAYMENT_STATUS.PENDING_PAYMENT:
      return 'payment-pending';

    case PAYMENT_STATUS.PAID:
      return 'payment-paid';

    case PAYMENT_STATUS.CANCELLED:
      return 'payment-cancelled';

    default:
      return 'payment-unknown';

  }
}

/* =========================================================

* PAYMENT METHOD
* ======================================================= */

function getPaymentMethodLabel(method) {
  const value = safeString(method).toLowerCase();

  switch (value) {
    case 'bank':
    case 'bank_transfer':
    case 'transfer':
      return 'Chuyển khoản ngân hàng';

    case 'cash':
      return 'Tiền mặt';

    case 'momo':
      return 'MoMo';

    case 'vnpay':
      return 'VNPay';

    default:
      return method
        ? safeString(method)
        : 'Chưa xác định';

  }
}

/* =========================================================

* ACTION NORMALIZATION
* ======================================================= */

function normalizeOwnerAction(value) {
  const action = safeString(value).toLowerCase();

  if (
    action === 'approve' ||
    action === 'approved' ||
    action === 'confirm' ||
    action === 'confirmed' ||
    action === 'paid' ||
    action === 'accept' ||
    action === 'accepted'
  ) {
    return BOOKING_STATUS.PAID;
  }

  if (
    action === 'cancel' ||
    action === 'cancelled' ||
    action === 'canceled' ||
    action === 'reject' ||
    action === 'rejected' ||
    action === 'deny' ||
    action === 'denied'
  ) {
    return BOOKING_STATUS.CANCELLED;
  }

  return '';
}

/* =========================================================

* PAYMENT STATUS NORMALIZATION
* ======================================================= */

/**

* Chuẩn hóa dữ liệu payment cũ nếu database còn tồn tại:
*
* waiting
* submitted
* approved
* rejected
*
* về enum mới:
*
* holding
* pending_payment
* paid
* cancelled
  */
function normalizePaymentStatus(value, bookingStatus = '') {
  const status = safeString(value).toLowerCase();

  switch (status) {
    case 'holding':
      return PAYMENT_STATUS.HOLDING;

    case 'pending_payment':
      return PAYMENT_STATUS.PENDING_PAYMENT;

    case 'paid':
      return PAYMENT_STATUS.PAID;

    case 'cancelled':
    case 'canceled':
      return PAYMENT_STATUS.CANCELLED;

    /*
     * Legacy
     */
    case 'waiting':
      return PAYMENT_STATUS.HOLDING;

    case 'submitted':
      return PAYMENT_STATUS.PENDING_PAYMENT;

    case 'approved':
      return PAYMENT_STATUS.PAID;

    case 'rejected':
      return PAYMENT_STATUS.CANCELLED;

    default:
      break;

  }

  /*
  
  * Nếu payment.status không có,
  * fallback theo booking.status.
    */
  switch (bookingStatus) {
    case BOOKING_STATUS.HOLDING:
      return PAYMENT_STATUS.HOLDING;

    case BOOKING_STATUS.PENDING_PAYMENT:

      return PAYMENT_STATUS.PENDING_PAYMENT;

    case BOOKING_STATUS.PAID:
      return PAYMENT_STATUS.PAID;

    case BOOKING_STATUS.CANCELLED:
      return PAYMENT_STATUS.CANCELLED;

    default:
      return PAYMENT_STATUS.HOLDING;

  }
}

/* =========================================================

* BUILD BOOKING VIEW
* ======================================================= */

function buildBookingView(booking, yard, customer) {
  const status =
    safeString(booking?.status).toLowerCase() ||
    BOOKING_STATUS.HOLDING;

  const paymentStatus = normalizePaymentStatus(
    booking?.payment?.status,
    status
  );

  const bookingId = safeString(booking?._id).toUpperCase();
  const bookingCode = normalizeBookingCode(
    booking?.bookingCode
  );

  const customerId = safeString(
    booking?.customer
  ).toUpperCase();

  const subtotal = formatMoney(
    booking?.subtotal
  );

  const discountAmount = formatMoney(
    booking?.discountAmount
  );

  const totalPrice = formatMoney(
    booking?.totalPrice
  );

  const yardId = safeString(
    booking?.yard || yard?._id
  );

  /*
  
  * Một số field có thể nằm trong booking snapshot,
  * một số field nằm ở Yard.
    */
  const categoryId =
    safeString(booking?.categoryId) ||
    safeString(yard?.categoryId);

  const categoryName =
    safeString(booking?.categoryName);

  const typeYardId =
    safeString(booking?.typeYardId);

  const typeYardName =
    safeString(booking?.typeYardName);

  const subFieldId =
    safeString(booking?.subFieldId);

  const subFieldName =
    safeString(booking?.subFieldName);

  const customerName =
    safeString(booking?.customerName) ||
    safeString(customer?.name) ||
    '';

  const customerEmail =
    safeString(booking?.customerEmail) ||
    safeString(customer?.email) ||
    '';

  const customerPhone =
    safeString(booking?.customerPhone) ||
    safeString(customer?.phone) ||
    '';

  const payment = booking?.payment || {};

  const yardAddress =
    normalizeAddress(booking?.yardAddress) ||
    normalizeAddress(booking?.address) ||
    normalizeAddress(yard?.address) ||
    normalizeAddress(booking?.yardLocation) ||
    normalizeAddress(yard?.location) ||
    '';

  const proofImage =
    safeString(payment?.billImage) ||
    safeString(payment?.billImageUrl) ||
    safeString(payment?.proofImage) ||
    safeString(booking?.billImage) ||
    '';

  const transactionId =
    safeString(payment?.transactionId) ||
    safeString(payment?.transactionCode) ||
    '';

  const transferContent =
    safeString(payment?.transferContent) ||
    '';

  const paymentMethod =
    safeString(payment?.method) ||
    '';

  const paymentPaidAt =
    payment?.paidAt
      ? payment.paidAt
      : null;

  /*
  
  * Nếu schema đang dùng cancelReason thì ưu tiên.
  * Nếu bản cũ dùng cancellationReason thì fallback.
    */
  const cancelReason =
    safeString(booking?.cancelReason) ||
    safeString(booking?.cancellationReason) ||
    '';

  /*
  
  * cancelledBy hiện tại ưu tiên enum actor:
  * customer | owner | system
  *
  * Nhưng vẫn trả nguyên giá trị database
  * để frontend có thể hiển thị nếu cần.
    */
  const cancelledBy =
    safeString(booking?.cancelledBy);

  const canApprove =
    status === BOOKING_STATUS.PENDING_PAYMENT &&
    paymentStatus === PAYMENT_STATUS.PENDING_PAYMENT;

  const canCancel =
    status === BOOKING_STATUS.HOLDING ||
    status === BOOKING_STATUS.PENDING_PAYMENT;

  const confirmed =
    status === BOOKING_STATUS.PAID;

  return {
    /*
    * Booking identifiers
    */
    _id: bookingId,
    id: bookingId,
    bookingId,
    bookingCode,

    /*
     * Status
     */
    status,
    statusLabel: getStatusLabel(status),
    statusClass: getStatusClass(status),

    paymentStatus,
    paymentStatusLabel:
      getPaymentStatusLabel(paymentStatus),
    paymentStatusClass:
      getPaymentStatusClass(paymentStatus),

    /*
     * Yard
     */
    yard: yardId,
    yardId,

    yardName:
      safeString(booking?.yardName) ||
      safeString(yard?.name),

    address: yardAddress,
    yardAddress,

    yardLocation:
      normalizeAddress(booking?.yardLocation) ||
      normalizeAddress(yard?.location) ||
      yardAddress,

    yardImage:
      safeString(booking?.yardImage) ||
      safeString(yard?.image),

    /*
     * Category / type
     */
    categoryId,
    categoryName,

    typeYardId,
    typeYardName,

    /*
     * Sub field
     */
    subFieldId,
    subFieldName,

    /*
     * Customer
     */
    customer: customerId,
    customerId,

    customerName,
    customerEmail,
    customerPhone,

    /*
     * Booking schedule
     */
    date: formatDate(booking?.date),

    startTime:
      safeString(booking?.startTime),

    endTime:
      safeString(booking?.endTime),

    slots:
      Array.isArray(booking?.slots)
        ? booking.slots
        : [],

    /*
     * Price
     */
    subtotal,
    discountAmount,
    totalPrice,

    /*
     * Voucher
     */
    voucher:
      booking?.voucher || null,

    voucherId:
      safeString(
        booking?.voucherId ||
        booking?.voucher?._id ||
        booking?.voucher?.id
      ),

    voucherCode:
      safeString(
        booking?.voucherCode ||
        booking?.voucher?.code
      ),

    /*
     * Payment
     */
    payment: {
      status: paymentStatus,

      method: paymentMethod,

      methodLabel:
        getPaymentMethodLabel(paymentMethod),

      transactionId,

      transferContent,

      billImage: proofImage,

      proofImage,

      paidAt: paymentPaidAt
    },

    paymentMethod,
    paymentMethodLabel:
      getPaymentMethodLabel(paymentMethod),

    transactionId,
    transferContent,

    billImage: proofImage,
    proofImage,

    paidAt: paymentPaidAt,

    /*
     * Cancellation
     */
    cancelledBy,
    cancelReason,

    cancelledAt:
      booking?.cancelledAt || null,

    /*
     * Holding
     */
    expiresAt:
      booking?.expiresAt || null,

    /*
     * Timestamps
     */
    createdAt:
      booking?.createdAt || null,

    updatedAt:
      booking?.updatedAt || null,

    /*
     * Frontend permissions
     */
    canApprove,
    canReject: false,
    canCancel,

    confirmed

  };
}

/* =========================================================

* GET OWNER BOOKINGS
* ======================================================= */

async function getOwnerBookings(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được chủ sân.'
      });
    }

    const ownerYards = await getOwnerYards(ownerId);

    const ownerYardIds = ownerYards.map(
      yard => safeString(yard._id)
    );

    /*
     * Chủ sân chưa có sân
     */
    if (ownerYardIds.length === 0) {
      const emptyStats = {
        total: 0,
        holding: 0,
        pendingPayment: 0,
        paid: 0,
        cancelled: 0,
        revenue: 0
      };

      if (
        request?.url === '/owner/orders' ||
        request?.routeOptions?.url === '/owner/orders'
      ) {
        return reply.view(
          'owner-bookings.pug',
          {
            title: 'Đơn đặt sân - SportHub',
            bookings: [],
            data: [],
            stats: emptyStats
          }
        );
      }

      return reply.send({
        success: true,
        data: [],
        bookings: [],
        stats: emptyStats
      });
    }

    const query = {
      yard: {
        $in: ownerYardIds
      }
    };

    const dateFilter = normalizeDateFilter(
      request?.query?.date
    );

    if (dateFilter) {
      query.date = dateFilter;
    }

    const statusFilter =
      safeString(request?.query?.status).toLowerCase();

    if (
      statusFilter &&
      Object.values(BOOKING_STATUS).includes(statusFilter)
    ) {
      query.status = statusFilter;
    }

    /*
     * Lấy bookings.
     */
    const bookings = await Booking.find(query)
      .sort({
        date: -1,
        startTime: -1,
        createdAt: -1
      })
      .lean();

    /*
     * Customer map.
     */
    const customerMap =
      await getCustomerMap(bookings);

    /*
     * Yard map.
     */
    const yardMap = new Map();

    for (const yard of ownerYards) {
      yardMap.set(
        safeString(yard._id),
        yard
      );
    }

    /*
     * Build view.
     */
    let data = bookings.map(booking => {
      const yard = yardMap.get(
        safeString(booking.yard)
      );

      const customer = customerMap.get(
        safeString(booking.customer)
      );

      return buildBookingView(
        booking,
        yard,
        customer
      );
    });

    /* =====================================================
     * SEARCH
     * =================================================== */

    const search = safeString(
      request?.query?.search
    ).toLowerCase();

    if (search) {
      data = data.filter(item => {
        const searchable = [
          item.bookingId,
          item.bookingCode,
          item.customerId,
          item.customerName,
          item.customerEmail,
          item.customerPhone,
          item.yardId,
          item.yardName,
          item.subFieldId,
          item.subFieldName,
          item.categoryName,
          item.typeYardName,
          item.status,
          item.statusLabel,
          item.paymentStatus,
          item.paymentStatusLabel,
          item.voucherCode,
          item.transactionId
        ]
          .map(value => safeString(value).toLowerCase())
          .join(' ');

        return searchable.includes(search);
      });
    }

    /* =====================================================
     * STATS
     * =================================================== */

    const stats = {
      total: data.length,

      holding: data.filter(
        item =>
          item.status === BOOKING_STATUS.HOLDING
      ).length,

      pendingPayment: data.filter(
        item =>
          item.status === BOOKING_STATUS.PENDING_PAYMENT
      ).length,

      paid: data.filter(
        item =>
          item.status === BOOKING_STATUS.PAID
      ).length,

      cancelled: data.filter(
        item =>
          item.status === BOOKING_STATUS.CANCELLED
      ).length,

      revenue: data
        .filter(
          item =>
            item.status === BOOKING_STATUS.PAID
        )
        .reduce(
          (total, item) =>
            total + formatMoney(item.totalPrice),
          0
        )
    };

    /*
     * Render trang owner.
     */
    const isOwnerOrdersPage =
      request?.url === '/owner/orders' ||
      request?.routeOptions?.url === '/owner/orders';

    if (isOwnerOrdersPage) {
      return reply.view(
        'owner-bookings.pug',
        {
          title: 'Đơn đặt sân - SportHub',

          bookings: data,

          data,

          stats,

          filters: {
            date: dateFilter,
            status: statusFilter,
            search
          }
        }
      );
    }

    /*
     * API response
     */
    return reply.send({
      success: true,

      data,

      bookings: data,

      stats
    });

  } catch (error) {
    request.log?.error?.(
      error,
      'getOwnerBookings error'
    );

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải danh sách booking của chủ sân.',
      error:
        process.env.NODE_ENV === 'development'
          ? error.message
          : undefined
    });

  }
}

async function getOwnerBookingNotifications(request, reply) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được chủ sân.'
      });
    }

    const sinceValue = safeString(request?.query?.since);
    const sinceDate = sinceValue ? new Date(sinceValue) : null;
    if (!sinceDate || Number.isNaN(sinceDate.getTime())) {
      return reply.code(400).send({
        success: false,
        message: 'Mốc thời gian nhận thông báo không hợp lệ.'
      });
    }

    const ownerYards = await getOwnerYards(ownerId);
    const ownerYardIds = ownerYards.map(yard => safeString(yard._id));
    if (!ownerYardIds.length) {
      return reply.send({ success: true, data: [] });
    }

    const bookings = await Booking.find({
      yard: { $in: ownerYardIds },
      createdAt: { $gt: sinceDate },
      status: { $in: [
        BOOKING_STATUS.HOLDING,
        BOOKING_STATUS.PENDING_PAYMENT,
        BOOKING_STATUS.PAID
      ] }
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const customerMap = await getCustomerMap(bookings);
    const yardMap = new Map(
      ownerYards.map(yard => [safeString(yard._id), yard])
    );

    const data = bookings.map(booking => buildBookingView(
      booking,
      yardMap.get(safeString(booking.yard)),
      customerMap.get(safeString(booking.customer))
    ));

    return reply.send({ success: true, data });
  } catch (error) {
    request.log?.error?.(error, 'getOwnerBookingNotifications error');
    return reply.code(500).send({
      success: false,
      message: 'Không thể tải thông báo booking.'
    });
  }
}

/* =========================================================

* GET OWNER BOOKING DETAIL
* ======================================================= */

async function getOwnerBookingDetail(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được chủ sân.'
      });
    }

    /*
     * :id luôn là BKxxx.
     *
     * KHÔNG dùng BKC ở endpoint này.
     */
    const bookingId = normalizeBookingId(
      request?.params?.id
    );

    if (!bookingId) {
      return reply.code(400).send({
        success: false,
        message: 'Mã booking không hợp lệ. Phải có dạng BK001.'
      });
    }

    const ownerYards = await getOwnerYards(ownerId);

    const ownerYardIds = ownerYards.map(
      yard => safeString(yard._id)
    );

    if (ownerYardIds.length === 0) {
      return reply.code(404).send({
        success: false,
        message: 'Chủ sân chưa có sân.'
      });
    }

    const booking = await Booking.findOne({
      _id: bookingId,

      yard: {
        $in: ownerYardIds
      }
    }).lean();

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy booking hoặc booking không thuộc sân của bạn.'
      });
    }

    const customerMap =
      await getCustomerMap([booking]);

    const yardMap = new Map();

    for (const yard of ownerYards) {
      yardMap.set(
        safeString(yard._id),
        yard
      );
    }

    const yard = yardMap.get(
      safeString(booking.yard)
    );

    const customer = customerMap.get(
      safeString(booking.customer)
    );

    const data = buildBookingView(
      booking,
      yard,
      customer
    );

    return reply.send({
      success: true,

      data,

      booking: data
    });

  } catch (error) {
    request.log?.error?.(
      error,
      'getOwnerBookingDetail error'
    );

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải chi tiết booking.',
      error:
        process.env.NODE_ENV === 'development'
          ? error.message
          : undefined
    });

  }
}

/* =========================================================

* UPDATE BOOKING STATUS
* ======================================================= */

/**

* Owner actions:
*
* APPROVE:
* pending_payment
*
   ↓

* paid
*
* CANCEL:
* holding
*
   ↓

* cancelled
*
* pending_payment
*
   ↓

* cancelled
*
* Không cho:
*
* paid -> cancelled
*
* paid -> paid lần nữa vẫn idempotent.
  */
async function updateBookingStatus(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được chủ sân.'
      });
    }

    /*
  
    * :id là BKxxx.
      */
    const bookingId = normalizeBookingId(
      request?.params?.id
    );

    if (!bookingId) {
      return reply.code(400).send({
        success: false,
        message: 'Mã booking không hợp lệ. Phải có dạng BK001.'
      });
    }

    const body = request?.body || {};

    /*
  
    * Có thể frontend gửi:
    *
    * status
    * action
    * bookingStatus
      */
    const requestedStatus =
      body.status ??
      body.action ??
      body.bookingStatus;

    const targetStatus =
      normalizeOwnerAction(
        requestedStatus
      );

    if (!targetStatus) {
      return reply.code(400).send({
        success: false,
        message:
          'Trạng thái không hợp lệ. Chỉ hỗ trợ approve hoặc cancel.'
      });
    }

    const reason =
      safeString(body.reason) ||
      safeString(body.cancelReason) ||
      safeString(body.cancellationReason);

    /*
  
    * Lấy các sân thuộc owner.
      */
    const ownerYards =
      await getOwnerYards(ownerId);

    const ownerYardIds =
      ownerYards.map(
        yard => safeString(yard._id)
      );

    if (ownerYardIds.length === 0) {
      return reply.code(404).send({
        success: false,
        message: 'Chủ sân chưa có sân.'
      });
    }

    /*
  
    * Tìm booking bằng _id = BKxxx.
    *
    * Tuyệt đối không tìm bằng bookingCode.
      */
    const booking = await Booking.findOne({
      _id: bookingId,

      yard: {
        $in: ownerYardIds
      }
    });

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy booking hoặc booking không thuộc sân của bạn.'
      });
    }

    const currentStatus =
      safeString(booking.status).toLowerCase() ||
      BOOKING_STATUS.HOLDING;

    const currentPaymentStatus =
      normalizePaymentStatus(
        booking?.payment?.status,
        currentStatus
      );

    /* =====================================================
  
    * APPROVE PAYMENT
    * =================================================== */


    if (
      targetStatus === BOOKING_STATUS.PAID
    ) {

      /*
       * Idempotent:
       * Nếu booking đã paid rồi thì không tiêu voucher lần nữa.
       */
      if (
        currentStatus === BOOKING_STATUS.PAID &&
        currentPaymentStatus === PAYMENT_STATUS.PAID
      ) {
        const ownerYard =
          ownerYards.find(
            yard =>
              safeString(yard._id) ===
              safeString(booking.yard)
          );

        const customerMap =
          await getCustomerMap([
            booking.toObject()
          ]);

        const customer =
          customerMap.get(
            safeString(booking.customer)
          );

        const data =
          buildBookingView(
            booking.toObject(),
            ownerYard,
            customer
          );

        return reply.send({
          success: true,

          message:
            'Booking đã được xác nhận thanh toán trước đó.',

          data,

          booking: data
        });
      }

      /*
       * Chỉ pending_payment mới được owner duyệt.
       */
      if (
        currentStatus !==
        BOOKING_STATUS.PENDING_PAYMENT
      ) {
        return reply.code(400).send({
          success: false,

          message:
            'Chỉ booking đang chờ xác nhận thanh toán mới được duyệt.'
        });
      }

      /*
       * Payment cũng phải pending_payment.
       */
      if (
        currentPaymentStatus !==
        PAYMENT_STATUS.PENDING_PAYMENT
      ) {
        return reply.code(400).send({
          success: false,

          message:
            'Trạng thái thanh toán không hợp lệ để duyệt.'
        });
      }

      /*
       * Phải có bill.
       */
      const billImage =
        safeString(
          booking?.payment?.billImage
        ) ||
        safeString(
          booking?.payment?.proofImage
        );

      if (!billImage) {
        return reply.code(400).send({
          success: false,

          message:
            'Booking chưa có ảnh bill thanh toán.'
        });
      }

      /*
       * =====================================================
       * 1. CHUYỂN BOOKING -> PAID
       * =====================================================
       */

      booking.status =
        BOOKING_STATUS.PAID;

      /*
       * Booking đã thanh toán thì
       * không còn thời gian holding.
       */
      booking.expiresAt = null;

      /*
       * =====================================================
       * 2. PAYMENT -> PAID
       * =====================================================
       */

      if (!booking.payment) {
        booking.payment = {};
      }

      booking.payment.status =
        PAYMENT_STATUS.PAID;

      booking.payment.paidAt =
        new Date();

      /*
       * =====================================================
       * 3. LƯU BOOKING
       * =====================================================
       */

      await booking.save();

      /*
       * =====================================================
       * 4. LOCK -> PERMANENT
       * =====================================================
       *
       * Booking._id = BK001
       *
       * TUYỆT ĐỐI KHÔNG dùng:
       * booking.bookingCode = BKC00001
       */

      await makeBookingLocksPermanent(
        booking._id
      );

      /*
       * =====================================================
       * 5. TIÊU VOUCHER
       * =====================================================
       *
       * Chỉ thực hiện ở đây, tức là sau khi booking
       * đã được owner duyệt thành PAID.
       *
       * Không giảm quantity.
       *
       * Chỉ:
       *
       * UserVoucher.isUsed = true
       * Voucher.usedCount += 1
       */

      let voucherResult = {
        consumed: false,

        reason:
          'Booking không sử dụng voucher.'
      };

      try {

        voucherResult =
          await paymentController
            .consumeVoucherForPaidBooking(
              booking
            );

      } catch (voucherError) {

        request.log?.error?.(
          voucherError,
          'consumeVoucherForPaidBooking error'
        );

        /*
         * Booking đã paid nhưng voucher lỗi.
         *
         * Không âm thầm bỏ qua lỗi để tránh tình trạng
         * booking paid nhưng voucher không được ghi nhận.
         */

        return reply.code(500).send({
          success: false,

          message:
            'Booking đã được thanh toán nhưng không thể cập nhật voucher.',

          bookingId:
            safeString(
              booking._id
            ),

          bookingCode:
            safeString(
              booking.bookingCode
            ),

          error:
            process.env.NODE_ENV ===
              'development'
              ? voucherError.message
              : undefined
        });
      }

      /*
       * =====================================================
       * 6. BUILD RESPONSE
       * =====================================================
       */

      const ownerYard =
        ownerYards.find(
          yard =>
            safeString(yard._id) ===
            safeString(booking.yard)
        );

      const customerMap =
        await getCustomerMap([
          booking.toObject()
        ]);

      const customer =
        customerMap.get(
          safeString(booking.customer)
        );

      const data =
        buildBookingView(
          booking.toObject(),
          ownerYard,
          customer
        );

      return reply.send({
        success: true,

        message:
          'Đã xác nhận thanh toán và booking đã được thanh toán.',

        data,

        booking: data,

        voucherResult
      });
    }



    /* =====================================================
  
    * CANCEL BOOKING
    * =================================================== */

    if (
      targetStatus === BOOKING_STATUS.CANCELLED
    ) {

      /*
      * Idempotent:
      * đã cancelled thì không cần hủy lại.
      */
      if (
        currentStatus ===
        BOOKING_STATUS.CANCELLED
      ) {
        return reply.send({
          success: true,
          message: 'Booking đã được hủy trước đó.'
        });
      }

      /*
      * Không cho owner hủy booking đã paid.
      */
      if (
        currentStatus ===
        BOOKING_STATUS.PAID
      ) {
        return reply.code(400).send({
          success: false,
          message:
            'Booking đã thanh toán, không thể hủy từ trạng thái này.'
        });
      }

      /*
      * Chỉ holding/pending_payment được owner hủy.
      */
      if (
        currentStatus !== BOOKING_STATUS.HOLDING &&
        currentStatus !== BOOKING_STATUS.PENDING_PAYMENT
      ) {
        return reply.code(400).send({
          success: false,
          message:
            'Trạng thái booking hiện tại không cho phép hủy.'
        });
      }

      /*
      * Booking status.
      */
      booking.status =
        BOOKING_STATUS.CANCELLED;

      /*
      * Không còn thời gian giữ sân.
      */
      booking.expiresAt = null;

      /*
      * Thời điểm hủy.
      */
      booking.cancelledAt =
        new Date();

      /*
      * Theo thiết kế hiện tại:
      * cancelledBy = owner | customer | system
      *
      * Không lưu ownerId vào cancelledBy.
      */
      if (
        booking.schema?.path('cancelledBy')
      ) {
        booking.cancelledBy = 'owner';
      }

      /*
      * Hỗ trợ cả tên field mới và tên field cũ.
      *
      * Field chuẩn:
      * cancelReason
      *
      * Legacy:
      * cancellationReason
      */
      if (
        booking.schema?.path('cancelReason')
      ) {
        booking.cancelReason =
          reason ||
          'Chủ sân hủy booking.';
      }

      if (
        booking.schema?.path('cancellationReason')
      ) {
        booking.cancellationReason =
          reason ||
          'Chủ sân hủy booking.';
      }

      /*
      * Payment cũng cancelled.
      */
      if (!booking.payment) {
        booking.payment = {};
      }

      booking.payment.status =
        PAYMENT_STATUS.CANCELLED;

      await booking.save();

      /*
      * QUAN TRỌNG:
      *
      * Release lock bằng BKxxx.
      *
      * KHÔNG dùng BKCxxxxx.
      */
      await releaseBookingLocks(
        booking._id
      );

      const ownerYard =
        ownerYards.find(
          yard =>
            safeString(yard._id) ===
            safeString(booking.yard)
        );

      const customerMap =
        await getCustomerMap([
          booking.toObject()
        ]);

      const customer =
        customerMap.get(
          safeString(booking.customer)
        );

      const data =
        buildBookingView(
          booking.toObject(),
          ownerYard,
          customer
        );

      return reply.send({
        success: true,


        message:
          'Đã hủy booking và giải phóng các slot.',

        data,

        booking: data


      });
    }

    /*
  
    * Fallback
      */
    return reply.code(400).send({
      success: false,
      message: 'Không thể cập nhật trạng thái booking.'
    });

  } catch (error) {
    request.log?.error?.(
      error,
      'updateBookingStatus error'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể cập nhật trạng thái booking.',
      error:
        process.env.NODE_ENV === 'development'
          ? error.message
          : undefined
    });

  }
}

/* =========================================================

* GET OWNER BOOKING STATS
* ======================================================= */

async function getOwnerBookingStats(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được chủ sân.'
      });
    }

    const ownerYards =
      await getOwnerYards(ownerId);

    const ownerYardIds =
      ownerYards.map(
        yard => safeString(yard._id)
      );

    if (ownerYardIds.length === 0) {
      return reply.send({
        success: true,

        stats: {
          total: 0,
          holding: 0,
          pendingPayment: 0,
          paid: 0,
          cancelled: 0,
          revenue: 0
        }
      });
    }

    const bookings =
      await Booking.find({
        yard: {
          $in: ownerYardIds
        }
      })
        .select(
          '_id bookingCode status totalPrice payment'
        )
        .lean();

    let holding = 0;
    let pendingPayment = 0;
    let paid = 0;
    let cancelled = 0;
    let revenue = 0;

    for (const booking of bookings) {
      const status =
        safeString(booking.status).toLowerCase();

      switch (status) {
        case BOOKING_STATUS.HOLDING:
          holding++;
          break;

        case BOOKING_STATUS.PENDING_PAYMENT:
          pendingPayment++;
          break;

        case BOOKING_STATUS.PAID:
          paid++;

          revenue +=
            formatMoney(
              booking.totalPrice
            );

          break;

        case BOOKING_STATUS.CANCELLED:
          cancelled++;
          break;

        default:
          break;
      }
    }

    const stats = {
      total: bookings.length,

      holding,

      pendingPayment,

      paid,

      cancelled,

      revenue
    };

    return reply.send({
      success: true,

      stats,

      data: stats
    });

  } catch (error) {
    request.log?.error?.(
      error,
      'getOwnerBookingStats error'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể tải thống kê booking.',
      error:
        process.env.NODE_ENV === 'development'
          ? error.message
          : undefined
    });

  }
}

/* =========================================================

* EXPORTS
* ======================================================= */

module.exports = {
  getOwnerBookings,
  getOwnerBookingNotifications,
  getOwnerBookingDetail,
  updateBookingStatus,
  getOwnerBookingStats,

  /*
  
  * Export helpers nếu route/controller khác cần dùng.
    */
  getOwnerId,
  getOwnerQuery,
  getOwnerYards,

  formatMoney,
  formatDate,
  normalizeDateFilter,

  normalizeBookingId,
  normalizeBookingCode,

  getCustomerMap,

  getStatusLabel,
  getStatusClass,

  getPaymentStatusLabel,
  getPaymentStatusClass,

  getPaymentMethodLabel,

  normalizeOwnerAction,
  normalizePaymentStatus,

  buildBookingView
};