const Booking = require('../models/booking.model');
const Yard = require('../models/yard.model');
const User = require('../models/user.model');

const BOOKING_STATUS = Object.freeze({
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
});

/* =========================================================
 * HELPERS
 * ======================================================= */

function safeString(value, fallback = '') {
  if (value === undefined || value === null) return fallback;
  return String(value).trim();
}

function getId(value) {
  if (value === undefined || value === null) return '';

  if (typeof value === 'object') {
    return safeString(value._id || value.id || value.userId);
  }

  return safeString(value);
}

function getOwnerIds(request) {
  const ids = new Set();
  const sources = [request?.user, request?.auth];

  for (const source of sources) {
    if (!source) continue;

    [
      source.userId,
      source._id,
      source.id,
      source.sub
    ].forEach(value => {
      const id = safeString(value);
      if (id) ids.add(id);
    });
  }

  return [...ids];
}

function getOwnerProfile(request) {
  return request?.user || request?.auth || {};
}

function normalizeAddress(value) {
  if (!value) return '';

  if (typeof value === 'string') {
    return value.trim();
  }

  if (typeof value === 'object') {
    return [
      value.address,
      value.street,
      value.ward,
      value.district,
      value.city
    ]
      .filter(Boolean)
      .map(item => String(item).trim())
      .filter(Boolean)
      .join(', ');
  }

  return safeString(value);
}

function getYardId(booking) {
  return getId(booking?.yardId || booking?.yard);
}

function getCustomerId(booking) {
  return getId(booking?.customerId || booking?.customer);
}

function normalizeStatus(value) {
  const status = safeString(value).toLowerCase();

  if (Object.values(BOOKING_STATUS).includes(status)) {
    return status;
  }

  return status;
}

function getPaymentStatus(booking) {
  return normalizeStatus(
    booking?.payment?.status ||
    booking?.paymentStatus ||
    ''
  );
}

function getBookingDateSortValue(value) {
  const raw = safeString(value);

  let match = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (match) {
    return new Date(
      Number(match[3]),
      Number(match[2]) - 1,
      Number(match[1])
    ).getTime();
  }

  match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3])
    ).getTime();
  }

  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getBookingDate(booking) {
  return safeString(booking?.date || booking?.displayDate);
}

function getCustomerSnapshot(booking) {
  const customer = booking?.customer &&
    typeof booking.customer === 'object'
    ? booking.customer
    : {};

  return {
    name: safeString(
      booking?.customerName ||
      customer.name ||
      customer.fullName ||
      customer.username
    ),
    email: safeString(
      booking?.customerEmail ||
      customer.email
    ),
    phone: safeString(
      booking?.customerPhone ||
      customer.phone
    )
  };
}

function getCustomerName(user, booking) {
  const snapshot = getCustomerSnapshot(booking);

  return safeString(
    user?.name ||
    user?.fullName ||
    user?.username ||
    snapshot.name,
    'Khách hàng'
  );
}

function getCustomerEmail(user, booking) {
  return safeString(
    user?.email || getCustomerSnapshot(booking).email
  );
}

function getCustomerPhone(user, booking) {
  return safeString(
    user?.phone || getCustomerSnapshot(booking).phone
  );
}

function getBookingCode(booking) {
  return safeString(
    booking?.bookingCode ||
    booking?.displayBookingCode
  );
}

function getTotalPrice(booking) {
  const amount = Number(booking?.totalPrice || 0);
  return Number.isFinite(amount) ? amount : 0;
}

function isPaid(booking) {
  return normalizeStatus(booking?.status) === BOOKING_STATUS.PAID;
}

function isPending(booking) {
  const status = normalizeStatus(booking?.status);
  const paymentStatus = getPaymentStatus(booking);

  return status === BOOKING_STATUS.PENDING_PAYMENT ||
    paymentStatus === BOOKING_STATUS.PENDING_PAYMENT;
}

/* =========================================================
 * LOAD OWNER YARDS
 * ======================================================= */

async function getOwnerYards(ownerIds) {
  if (!Array.isArray(ownerIds) || ownerIds.length === 0) {
    return [];
  }

  return Yard.find({
    ownerId: { $in: ownerIds }
  })
    .select(
      '_id name location address image status ownerId'
    )
    .sort({ createdAt: -1 })
    .lean();
}

/* =========================================================
 * LOAD BOOKINGS
 * ======================================================= */

async function getBookingsForYards(yardIds) {
  if (!Array.isArray(yardIds) || yardIds.length === 0) {
    return [];
  }

  return Booking.find({
    yard: { $in: yardIds }
  })
    .sort({ createdAt: -1 })
    .lean();
}

/* =========================================================
 * LOAD CUSTOMER USERS
 *
 * Booking.customer có thể là mã KH001 hoặc userId.
 * Tạo map theo cả userId và _id để hỗ trợ hai dạng.
 * ======================================================= */

async function getCustomerMap(bookings) {
  const customerIds = new Set();

  for (const booking of bookings) {
    const id = getCustomerId(booking);
    if (id) customerIds.add(id);
  }

  if (customerIds.size === 0) {
    return new Map();
  }

  const conditions = [];

  for (const id of customerIds) {
    conditions.push({ _id: id });
    conditions.push({ userId: id });
  }

  const users = await User.find({
    $or: conditions
  })
    .select('_id userId name fullName username email phone role')
    .lean();

  const map = new Map();

  for (const user of users) {
    const mongoId = safeString(user._id);
    const userId = safeString(user.userId);

    if (mongoId) map.set(mongoId, user);
    if (userId) map.set(userId, user);
  }

  return map;
}

/* =========================================================
 * BUILD CUSTOMER SUMMARY
 * ======================================================= */

function buildCustomerRecord(customerId, bookings, customerMap) {
  const sortedBookings = [...bookings].sort((a, b) => {
    return getBookingDateSortValue(getBookingDate(b)) -
      getBookingDateSortValue(getBookingDate(a));
  });

  const latest = sortedBookings[0] || {};
  const user = customerMap.get(customerId) || {};
  const snapshotBooking = sortedBookings.find(booking => {
    const snapshot = getCustomerSnapshot(booking);

    return snapshot.name || snapshot.email || snapshot.phone;
  }) || latest;

  const paidTotal = sortedBookings
    .filter(isPaid)
    .reduce((sum, booking) => sum + getTotalPrice(booking), 0);

  const statuses = [
    ...new Set(sortedBookings.map(booking =>
      normalizeStatus(booking.status)
    ).filter(Boolean))
  ];

  return {
    customerId,
    name: getCustomerName(user, snapshotBooking),
    email: getCustomerEmail(user, snapshotBooking),
    phone: getCustomerPhone(user, snapshotBooking),

    bookingCount: sortedBookings.length,
    paidTotal,

    latestBookingDate: getBookingDate(latest),
    latestStartTime: safeString(latest.startTime),

    statuses,

    bookings: sortedBookings.map(booking => ({
      bookingId: safeString(booking._id),
      bookingCode: getBookingCode(booking),

      date: getBookingDate(booking),
      startTime: safeString(booking.startTime),
      endTime: safeString(booking.endTime),

      subFieldId: safeString(booking.subFieldId),
      subFieldName: safeString(booking.subFieldName),
      typeYardName: safeString(booking.typeYardName),

      status: normalizeStatus(booking.status),
      paymentStatus: getPaymentStatus(booking),

      totalPrice: getTotalPrice(booking)
    }))
  };
}

function buildYardSummary(yard, yardBookings, customerMap) {
  const customerIds = new Set();

  for (const booking of yardBookings) {
    const customerId = getCustomerId(booking);
    if (customerId) customerIds.add(customerId);
  }

  const revenue = yardBookings
    .filter(isPaid)
    .reduce((sum, booking) => sum + getTotalPrice(booking), 0);

  const pendingCount = yardBookings.filter(isPending).length;

  return {
    id: safeString(yard._id),
    name: safeString(yard.name, 'Chưa đặt tên'),
    address: normalizeAddress(yard.location || yard.address),
    image: safeString(yard.image),
    status: safeString(yard.status),

    customerCount: customerIds.size,
    bookingCount: yardBookings.length,
    pendingCount,
    revenue
  };
}

/* =========================================================
 * GET OWNER CUSTOMERS PAGE
 * GET /owner/customer
 * GET /owner/customers
 * ======================================================= */

async function renderOwnerCustomers(request, reply) {
  try {
    const ownerIds = getOwnerIds(request);

    if (ownerIds.length === 0) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản chủ sân.'
      });
    }

    return reply.view('owner-customers.pug', {
      title: 'Khách hàng - SportHub',
      user: getOwnerProfile(request),
      settingsUser: getOwnerProfile(request)
    });
  } catch (error) {
    request.log?.error(error, 'RENDER OWNER CUSTOMERS ERROR');

    return reply.code(500).send({
      success: false,
      message: 'Không thể mở trang quản lý khách hàng.'
    });
  }
}

/**
 * Render customer list for a single yard.
 * GET /owner/customers/:yardId
 */
async function renderOwnerCustomersDetail(request, reply) {
  try {
    const ownerIds = getOwnerIds(request);
    const yardId = safeString(request.params?.yardId);

    if (ownerIds.length === 0) {
      return reply.code(401).send({
        success: false,
        message: 'Khong xac dinh duoc tai khoan chu san.'
      });
    }

    if (!yardId) {
      return reply.code(400).send({
        success: false,
        message: 'Thieu ma co so.'
      });
    }

    // Check ownership before rendering the page, so the URL cannot expose
    // a yard page to another owner (the API performs the same check).
    const yard = await Yard.findOne({
      _id: yardId,
      ownerId: { $in: ownerIds }
    }).select('_id').lean();

    if (!yard) {
      return reply.code(404).send({
        success: false,
        message: 'Khong tim thay co so hoac ban khong co quyen truy cap.'
      });
    }

    return reply.view('owner-customers-detail.pug', {
      title: 'Khach hang cua co so - SportHub',
      user: getOwnerProfile(request),
      settingsUser: getOwnerProfile(request)
    });
  } catch (error) {
    request.log?.error(error, 'RENDER OWNER CUSTOMERS DETAIL ERROR');
    return reply.code(500).send({
      success: false,
      message: 'Khong the mo trang khach hang cua co so.'
    });
  }
}

/* =========================================================
 * GET YARDS + OVERVIEW
 * GET /api/owner/customers
 * ======================================================= */

async function getOwnerCustomerYards(request, reply) {
  try {
    const ownerIds = getOwnerIds(request);

    if (ownerIds.length === 0) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản chủ sân.'
      });
    }

    const yards = await getOwnerYards(ownerIds);
    const yardIds = yards.map(yard => safeString(yard._id));
    const bookings = await getBookingsForYards(yardIds);
    const customerMap = await getCustomerMap(bookings);

    const bookingsByYard = new Map();

    for (const yardId of yardIds) {
      bookingsByYard.set(yardId, []);
    }

    for (const booking of bookings) {
      const yardId = getYardId(booking);

      if (!bookingsByYard.has(yardId)) continue;
      bookingsByYard.get(yardId).push(booking);
    }

    const data = yards.map(yard => {
      const yardId = safeString(yard._id);

      return buildYardSummary(
        yard,
        bookingsByYard.get(yardId) || [],
        customerMap
      );
    });

    const allCustomerIds = new Set();

    for (const booking of bookings) {
      const customerId = getCustomerId(booking);
      if (customerId) allCustomerIds.add(customerId);
    }

    const summary = {
      yardCount: yards.length,
      customerCount: allCustomerIds.size,
      bookingCount: bookings.length,

      revenue: bookings
        .filter(isPaid)
        .reduce((sum, booking) => sum + getTotalPrice(booking), 0)
    };

    return reply.send({
      success: true,
      data,
      summary
    });
  } catch (error) {
    request.log?.error(error, 'GET OWNER CUSTOMER YARDS ERROR');

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải danh sách cơ sở.'
    });
  }
}

/* =========================================================
 * GET CUSTOMERS BY YARD
 * GET /api/owner/customers/:yardId
 * ======================================================= */

async function getCustomersByYard(request, reply) {
  try {
    const ownerIds = getOwnerIds(request);
    const yardId = safeString(request.params?.yardId);

    if (ownerIds.length === 0) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản chủ sân.'
      });
    }

    if (!yardId) {
      return reply.code(400).send({
        success: false,
        message: 'Thiếu mã cơ sở.'
      });
    }

    // Chỉ cho phép truy cập cơ sở thuộc chủ sân đang đăng nhập.
    const yard = await Yard.findOne({
      _id: yardId,
      ownerId: { $in: ownerIds }
    })
      .select('_id name location address image status ownerId')
      .lean();

    if (!yard) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy cơ sở hoặc bạn không có quyền truy cập.'
      });
    }

    const bookings = await getBookingsForYards([yardId]);
    const customerMap = await getCustomerMap(bookings);

    const bookingsByCustomer = new Map();

    for (const booking of bookings) {
      const customerId = getCustomerId(booking);
      if (!customerId) continue;

      if (!bookingsByCustomer.has(customerId)) {
        bookingsByCustomer.set(customerId, []);
      }

      bookingsByCustomer.get(customerId).push(booking);
    }

    const data = [...bookingsByCustomer.entries()]
      .map(([customerId, customerBookings]) =>
        buildCustomerRecord(customerId, customerBookings, customerMap)
      )
      .sort((a, b) => {
        return getBookingDateSortValue(b.latestBookingDate) -
          getBookingDateSortValue(a.latestBookingDate);
      });

    const summary = {
      customerCount: data.length,
      bookingCount: bookings.length,
      pendingCount: bookings.filter(isPending).length,
      revenue: bookings
        .filter(isPaid)
        .reduce((sum, booking) => sum + getTotalPrice(booking), 0)
    };

    return reply.send({
      success: true,
      yard: {
        id: safeString(yard._id),
        name: safeString(yard.name),
        address: normalizeAddress(yard.location || yard.address)
      },
      summary,
      data
    });
  } catch (error) {
    request.log?.error(error, 'GET CUSTOMERS BY YARD ERROR');

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải khách hàng tại cơ sở này.'
    });
  }
}

module.exports = {
  renderOwnerCustomers,
  renderOwnerCustomersDetail,
  getOwnerCustomerYards,
  getCustomersByYard
};