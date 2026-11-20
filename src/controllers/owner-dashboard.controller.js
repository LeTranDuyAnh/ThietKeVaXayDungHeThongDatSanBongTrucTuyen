const Yard = require('../models/yard.model');
const Booking = require('../models/booking.model');
const User = require('../models/user.model');

// ============================================================
// HELPERS
// ============================================================

function safeString(value) {
  if (value === undefined || value === null) {
    return '';
  }

  return String(value).trim();
}

function getOwnerId(request) {
  const user = request.user || request.auth || {};

  const candidates = [
    user.userId,
    user.id,
    user._id,
    user.sub,
    request.userId
  ];

  for (const value of candidates) {
    const id = safeString(value);

    if (id) return id;
  }

  return '';
}

function getTodayDMY() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).formatToParts(new Date());

  const result = {};

  for (const part of parts) {
    if (part.type !== 'literal') {
      result[part.type] = part.value;
    }
  }

  return `${result.day}/${result.month}/${result.year}`;
}

function getCurrentMonthYear() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: '2-digit',
    year: 'numeric'
  }).formatToParts(new Date());

  const result = {};

  for (const part of parts) {
    if (part.type !== 'literal') {
      result[part.type] = part.value;
    }
  }

  return {
    month: result.month,
    year: result.year
  };
}

function getBookingStatus(booking) {
  return safeString(booking.status).toLowerCase();
}

function getPaymentStatus(booking) {
  return safeString(booking.payment?.status).toLowerCase();
}

function isCancelled(booking) {
  return (
    getBookingStatus(booking) === 'cancelled' ||
    getPaymentStatus(booking) === 'cancelled'
  );
}

function isPaid(booking) {
  return (
    getBookingStatus(booking) === 'paid' ||
    getPaymentStatus(booking) === 'paid'
  );
}

function isPending(booking) {
  if (isCancelled(booking) || isPaid(booking)) {
    return false;
  }

  return [
    'holding',
    'pending_payment'
  ].includes(getBookingStatus(booking)) ||
    [
      'holding',
      'pending_payment'
    ].includes(getPaymentStatus(booking));
}

function getBookingAmount(booking) {
  const amount = Number(
    booking.totalPrice ?? booking.payment?.amount ?? 0
  );

  return Number.isFinite(amount) && amount > 0
    ? amount
    : 0;
}

function formatVND(value) {
  return new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function getDateParts(dateString) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(
    safeString(dateString)
  );

  if (!match) return null;

  return {
    day: match[1],
    month: match[2],
    year: match[3]
  };
}

// ============================================================
// GET DASHBOARD DATA
// ============================================================

async function getOwnerDashboardData(ownerId) {
  if (!ownerId) {
    const error = new Error(
      'Không xác định được ID chủ sân.'
    );

    error.statusCode = 401;
    throw error;
  }

  const today = getTodayDMY();
  const currentMonthYear = getCurrentMonthYear();

  // ----------------------------------------------------------
  // 1. LẤY SÂN THUỘC CHỦ SÂN
  // ----------------------------------------------------------

  const yards = await Yard.find({
    ownerId: ownerId
  })
    .sort({ createdAt: -1 })
    .lean();

  const yardIds = yards.map((yard) => safeString(yard._id));

  const yardMap = new Map(
    yards.map((yard) => [
      safeString(yard._id),
      yard
    ])
  );

  // ----------------------------------------------------------
  // 2. TỔNG KHÁCH HÀNG
  // User model cần có trường role = customer.
  // ----------------------------------------------------------

  const totalCustomers = await User.countDocuments({
    role: 'customer'
  });

  // Nếu chủ sân chưa có sân, vẫn trả dữ liệu đầy đủ.
  if (yardIds.length === 0) {
    return {
      today,

      overview: {
        totalFields: 0,
        totalYards: 0,
        totalCustomers,
        totalBookings: 0,
        todayBookings: 0,
        todayRevenue: 0,
        monthRevenue: 0,
        totalRevenue: 0,
        pendingBookings: 0
      },

      yards: [],
      bookingsToday: [],
      performanceList: [],

      revenueChart: Array.from(
        { length: 7 },
        (_, index) => {
          const date = new Date();
          date.setDate(date.getDate() - (6 - index));

          return {
            label: new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Asia/Ho_Chi_Minh',
              day: '2-digit',
              month: '2-digit'
            }).format(date),
            revenue: 0
          };
        }
      )
    };
  }

  // ----------------------------------------------------------
  // 3. LẤY BOOKING THUỘC CÁC SÂN CỦA CHỦ SÂN
  // ----------------------------------------------------------

  const bookings = await Booking.find({
    yard: { $in: yardIds }
  })
    .sort({
      createdAt: -1,
      startTime: 1
    })
    .lean();

  const validBookings = bookings.filter(
    (booking) => !isCancelled(booking)
  );

  const paidBookings = bookings.filter(isPaid);

  const todayBookingsRaw = bookings.filter(
    (booking) => safeString(booking.date) === today
  );

  // Tra cứu tên khách theo mã customer (ví dụ KH001) từ User._id.
  const customerIds = [
    ...new Set(
      todayBookingsRaw
        .map((booking) => safeString(booking.customer))
        .filter(Boolean)
    )
  ];

  const customers = customerIds.length
    ? await User.find({
        _id: { $in: customerIds },
        role: 'customer'
      })
        .select({ _id: 1, name: 1 })
        .lean()
    : [];

  const customerMap = new Map(
    customers.map((customer) => [
      safeString(customer._id),
      safeString(customer.name)
    ])
  );

  const todayValidBookings = todayBookingsRaw.filter(
    (booking) => !isCancelled(booking)
  );

  const todayPaidBookings = todayBookingsRaw.filter(isPaid);

  // ----------------------------------------------------------
  // 4. DOANH THU
  // Chỉ tính booking đã thanh toán.
  // ----------------------------------------------------------

  const todayRevenue = todayPaidBookings.reduce(
    (sum, booking) => sum + getBookingAmount(booking),
    0
  );

  const monthRevenue = paidBookings
    .filter((booking) => {
      const parts = getDateParts(booking.date);

      return parts &&
        parts.month === currentMonthYear.month &&
        parts.year === currentMonthYear.year;
    })
    .reduce(
      (sum, booking) => sum + getBookingAmount(booking),
      0
    );

  const totalRevenue = paidBookings.reduce(
    (sum, booking) => sum + getBookingAmount(booking),
    0
  );

  const overview = {
    totalFields: yards.length,
    totalYards: yards.length,
    totalCustomers,

    totalBookings: validBookings.length,
    todayBookings: todayValidBookings.length,
    pendingBookings: bookings.filter(isPending).length,

    todayRevenue,
    monthRevenue,
    totalRevenue,

    todayRevenueFormatted: formatVND(todayRevenue),
    monthRevenueFormatted: formatVND(monthRevenue),
    totalRevenueFormatted: formatVND(totalRevenue)
  };

  // ----------------------------------------------------------
  // 5. DANH SÁCH SÂN
  // Giữ các tên trường mà Pug đang dùng.
  // ----------------------------------------------------------

  const enrichedYards = yards.map((yard) => {
    const yardBookings = validBookings.filter(
      (booking) =>
        safeString(booking.yard) === safeString(yard._id)
    );

    const paidYardBookings = yardBookings.filter(isPaid);

    return {
      ...yard,

      _id: yard._id,
      name: yard.name || 'Sân chưa đặt tên',

      type:
        yard.type ||
        yard.typeYardName ||
        yard.categoryName ||
        'Sân thể thao',

      location:
        yard.location ||
        yard.address ||
        '',

      status: safeString(yard.status).toLowerCase(),

      // Nếu model có sẵn số sân con thì giữ nguyên.
      subFieldsCount: Number(yard.subFieldsCount) || 0,

      bookingCount: yardBookings.length,

      revenue: paidYardBookings.reduce(
        (sum, booking) => sum + getBookingAmount(booking),
        0
      )
    };
  });

  // ----------------------------------------------------------
  // 6. LỊCH ĐẶT SÂN HÔM NAY
  // ----------------------------------------------------------

  const bookingsToday = todayBookingsRaw
    .sort((a, b) =>
      safeString(a.startTime).localeCompare(
        safeString(b.startTime)
      )
    )
    .map((booking) => {
      const yard = yardMap.get(safeString(booking.yard));

      return {
        ...booking,

        yardName:
          yard?.name ||
          safeString(booking.yard) ||
          'Sân thể thao',

        customerName:
          safeString(booking.customerName) ||
          customerMap.get(safeString(booking.customer)) ||
          'Khách hàng',

        totalPrice: getBookingAmount(booking),

        status: getBookingStatus(booking),

        paymentStatus: getPaymentStatus(booking)
      };
    });

  // ----------------------------------------------------------
  // 7. HIỆU SUẤT SÂN
  // Đồng bộ percent và orders với Pug.
  // ----------------------------------------------------------

  const performanceList = enrichedYards.map((yard) => {
    const yardBookings = validBookings.filter(
      (booking) =>
        safeString(booking.yard) === safeString(yard._id)
    );

    const paidCount = yardBookings.filter(isPaid).length;

    const percent = yardBookings.length
      ? Math.round((paidCount / yardBookings.length) * 100)
      : 0;

    return {
      _id: yard._id,
      name: yard.name,

      percent,
      orders: yardBookings.length,

      bookingCount: yardBookings.length,
      paidCount,

      revenue: yard.revenue
    };
  });

  // ----------------------------------------------------------
  // 8. BIỂU ĐỒ DOANH THU 7 NGÀY
  // ----------------------------------------------------------

  const dateLabels = [];

  const nowParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  const [year, month, day] = nowParts.split('-').map(Number);

  const todayUtc = new Date(
    Date.UTC(year, month - 1, day)
  );

  for (let offset = 6; offset >= 0; offset--) {
    const date = new Date(todayUtc);

    date.setUTCDate(date.getUTCDate() - offset);

    const dd = String(date.getUTCDate()).padStart(2, '0');
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = date.getUTCFullYear();

    dateLabels.push({
      date: `${dd}/${mm}/${yyyy}`,
      label: `${dd}/${mm}`
    });
  }

  const revenueChart = dateLabels.map((item) => {
    const revenue = paidBookings
      .filter(
        (booking) => safeString(booking.date) === item.date
      )
      .reduce(
        (sum, booking) => sum + getBookingAmount(booking),
        0
      );

    return {
      date: item.date,
      label: item.label,
      revenue
    };
  });

  return {
    today,
    overview,
    yards: enrichedYards,
    bookingsToday,
    performanceList,
    revenueChart
  };
}

// ============================================================
// RENDER DASHBOARD
// GET /owner/dashboard
// ============================================================

async function renderOwnerDashboard(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được chủ sân. Vui lòng đăng nhập lại.'
      });
    }

    const [data, owner] = await Promise.all([
      getOwnerDashboardData(ownerId),
      User.findById(ownerId).select('name email').lean()
    ]);

    return reply.view('owner-dashboard.pug', {
      title: 'Dashboard quản lý - SportHub',
      user: {
        ...(request.user || request.auth || {}),
        ...(owner || {})
      },

      today: data.today,
      overview: data.overview,
      yards: data.yards,
      bookingsToday: data.bookingsToday,
      performanceList: data.performanceList,
      revenueChart: data.revenueChart
    });
  } catch (error) {
    request.log.error(
      { err: error },
      'Lỗi render dashboard chủ sân'
    );

    return reply.code(error.statusCode || 500).send({
      success: false,
      message: error.statusCode === 401
        ? error.message
        : 'Không thể tải dashboard chủ sân.'
    });
  }
}

// ============================================================
// DASHBOARD API
// GET /api/owner/dashboard
// ============================================================

async function getOwnerDashboardApi(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message: 'Không xác định được chủ sân. Vui lòng đăng nhập lại.'
      });
    }

    const data = await getOwnerDashboardData(ownerId);

    return reply.send({
      success: true,
      data
    });
  } catch (error) {
    request.log.error(
      { err: error },
      'Lỗi API dashboard chủ sân'
    );

    return reply.code(error.statusCode || 500).send({
      success: false,
      message: error.statusCode === 401
        ? error.message
        : 'Không thể lấy dữ liệu dashboard.'
    });
  }
}

module.exports = {
  renderOwnerDashboard,
  getOwnerDashboardApi,
  getOwnerDashboardData,
  getOwnerId,
  getTodayDMY
};

// ============================================================
// OWNER REVENUE REPORT
// ============================================================

function dateToDMY(date) {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

function dmyToUTC(value) {
  const parts = getDateParts(value);
  return parts ? Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) : null;
}

async function buildOwnerReport(ownerId, query = {}) {
  if (!ownerId) {
    const error = new Error('Không xác định được ID chủ sân.');
    error.statusCode = 401;
    throw error;
  }
  const period = ['day', 'month', 'quarter', 'year'].includes(query.period) ? query.period : 'month';
  const nowParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).split('-').map(Number);
  let year = Number(query.year) || nowParts[0];
  let month = Math.min(12, Math.max(1, Number(query.month) || nowParts[1]));
  let quarter = Math.min(4, Math.max(1, Number(query.quarter) || Math.ceil(month / 3)));
  const fromInput = safeString(query.from);
  const toInput = safeString(query.to);
  let from;
  let to;
  if (period === 'day') {
    const day = Number(query.day) || nowParts[2];
    from = Date.UTC(year, month - 1, day);
    to = from + 86400000;
  } else if (period === 'month') {
    from = Date.UTC(year, month - 1, 1);
    to = Date.UTC(year, month, 1);
  } else if (period === 'quarter') {
    month = (quarter - 1) * 3 + 1;
    from = Date.UTC(year, month - 1, 1);
    to = Date.UTC(year, month + 2, 1);
  } else {
    from = Date.UTC(year, 0, 1);
    to = Date.UTC(year + 1, 0, 1);
  }
  if (fromInput && toInput) {
    const parsedFrom = dmyToUTC(fromInput);
    const parsedTo = dmyToUTC(toInput);
    if (parsedFrom !== null && parsedTo !== null && parsedTo >= parsedFrom) {
      from = parsedFrom;
      to = parsedTo + 86400000;
    }
  }
  const yards = await Yard.find({ ownerId }).select('_id name').lean();
  const ids = yards.map((yard) => safeString(yard._id));
  const bookings = ids.length ? await Booking.find({ yard: { $in: ids } }).lean() : [];
  const paid = bookings.filter((b) => isPaid(b) && !isCancelled(b));
  const matching = paid.filter((b) => {
    const ts = dmyToUTC(b.date);
    return ts !== null && ts >= from && ts < to;
  });
  const labels = [];
  const bucket = (ts) => period === 'day' ? 'Giờ' : period === 'year' || period === 'quarter' ? 'Tháng' : 'Ngày';
  if (period === 'day') {
    for (let h = 0; h < 24; h++) labels.push({ key: `${String(h).padStart(2, '0')}`, label: `${String(h).padStart(2, '0')}:00` });
  } else if (period === 'year' || period === 'quarter') {
    for (let ts = from; ts < to; ts = Date.UTC(new Date(ts).getUTCFullYear(), new Date(ts).getUTCMonth() + 1, 1)) labels.push({ key: `${new Date(ts).getUTCFullYear()}-${String(new Date(ts).getUTCMonth() + 1).padStart(2, '0')}`, label: `T${new Date(ts).getUTCMonth() + 1}` });
  } else {
    for (let ts = from; ts < to; ts += 86400000) labels.push({ key: dateToDMY(new Date(ts)), label: String(new Date(ts).getUTCDate()).padStart(2, '0') });
  }
  const series = labels.map((item) => {
    const rows = matching.filter((b) => period === 'day' ? safeString(b.startTime).slice(0, 2) === item.key : period === 'year' || period === 'quarter' ? (() => { const p = getDateParts(b.date); return p && `${p.year}-${p.month}` === item.key; })() : b.date === item.key);
    return { label: item.label, revenue: rows.reduce((sum, b) => sum + getBookingAmount(b), 0), bookings: rows.length };
  });
  const totalRevenue = matching.reduce((sum, b) => sum + getBookingAmount(b), 0);
  const yardMap = new Map(yards.map((y) => [safeString(y._id), y.name || 'Sân thể thao']));
  const yardStats = yards.map((y) => {
    const rows = matching.filter((b) => safeString(b.yard) === safeString(y._id));
    return { name: y.name || 'Sân thể thao', revenue: rows.reduce((sum, b) => sum + getBookingAmount(b), 0), bookings: rows.length };
  }).sort((a, b) => b.revenue - a.revenue);
  const title = period === 'day' ? `Ngày ${String(Number(query.day) || nowParts[2]).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}` : period === 'month' ? `Tháng ${month}/${year}` : period === 'quarter' ? `Quý ${quarter}/${year}` : `Năm ${year}`;
  return { period, title, totalRevenue, bookingCount: matching.length, average: matching.length ? Math.round(totalRevenue / matching.length) : 0, series, yardStats, bucket: bucket() };
}

async function renderOwnerReport(request, reply) {
  const ownerId = getOwnerId(request);
  if (!ownerId) return reply.code(401).send({ success: false, message: 'Vui lòng đăng nhập lại.' });
  const owner = await User.findById(ownerId).select('name email').lean();
  return reply.view('owner-report.pug', { title: 'Báo cáo doanh thu - SportHub', user: { ...(request.user || {}), ...(owner || {}) }, activePage: 'bao-cao' });
}

async function getOwnerReportApi(request, reply) {
  try {
    const data = await buildOwnerReport(getOwnerId(request), request.query || {});
    return reply.send({ success: true, data });
  } catch (error) {
    request.log.error({ err: error }, 'Lỗi tải báo cáo chủ sân');
    return reply.code(error.statusCode || 500).send({ success: false, message: error.statusCode === 401 ? error.message : 'Không thể tải báo cáo.' });
  }
}

module.exports.renderOwnerReport = renderOwnerReport;
module.exports.getOwnerReportApi = getOwnerReportApi;
