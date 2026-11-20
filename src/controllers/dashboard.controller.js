const Field = require('../models/Field');
const Order = require('../models/Order');

// Các trạng thái được tính là doanh thu thực tế (đã/sẽ thu tiền)
const REVENUE_STATUSES = ['confirmed', 'completed'];

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function pctChange(current, previous) {
  if (!previous) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10; // 1 số thập phân
}

/**
 * GET /dashboard
 * Render trang dashboard (SSR bằng Pug). Số liệu ban đầu (hôm nay) được
 * nạp sẵn để tránh màn hình trắng; các nút lọc 7 ngày/30 ngày/Tháng này
 * gọi API bên dưới qua fetch() để cập nhật lại không cần reload trang.
 */
exports.renderDashboard = async (req, res, next) => {
  try {
    const ownerId = req.user.ownerId;
    const overview = await getOverviewData(ownerId);
    const revenueChart = await getRevenueChartData(ownerId, 7);
    const orderClassification = await getOrderClassificationData(ownerId, 'day');

    res.render('dashboard', {
      user: req.user,
      overview,
      revenueChart,
      orderClassification,
    });
  } catch (err) {
    next(err);
  }
};

/** GET /api/dashboard/overview -> 6 thẻ số liệu đầu trang */
exports.getOverview = async (req, res, next) => {
  try {
    const data = await getOverviewData(req.user.ownerId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

/** GET /api/dashboard/revenue-chart?range=7|30|90|365 */
exports.getRevenueChart = async (req, res, next) => {
  try {
    const range = parseInt(req.query.range, 10) || 7;
    const data = await getRevenueChartData(req.user.ownerId, range);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

/** GET /api/dashboard/order-classification?period=day|week|month */
exports.getOrderClassification = async (req, res, next) => {
  try {
    const period = ['day', 'week', 'month'].includes(req.query.period) ? req.query.period : 'day';
    const data = await getOrderClassificationData(req.user.ownerId, period);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};


async function getOverviewData(ownerId) {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const [
    totalFields,
    activeFields,
    todayOrdersCount,
    yesterdayOrdersCount,
    pendingOrdersCount,
    todayRevenueAgg,
    monthRevenueAgg,
  ] = await Promise.all([
    Field.countDocuments({ ownerId }),
    Field.countDocuments({ ownerId, status: 'active' }),
    Order.countDocuments({ ownerId, createdAt: { $gte: startOfDay(now), $lte: endOfDay(now) } }),
    Order.countDocuments({
      ownerId,
      createdAt: { $gte: startOfDay(yesterday), $lte: endOfDay(yesterday) },
    }),
    Order.countDocuments({ ownerId, status: 'pending' }),
    Order.aggregate([
      {
        $match: {
          ownerId,
          status: { $in: REVENUE_STATUSES },
          createdAt: { $gte: startOfDay(now), $lte: endOfDay(now) },
        },
      },
      { $group: { _id: null, total: { $sum: '$totalPrice' } } },
    ]),
    Order.aggregate([
      {
        $match: {
          ownerId,
          status: { $in: REVENUE_STATUSES },
          createdAt: { $gte: startOfMonth(now), $lte: endOfDay(now) },
        },
      },
      { $group: { _id: null, total: { $sum: '$totalPrice' } } },
    ]),
  ]);

  const usageRate = totalFields > 0 ? Math.round((activeFields / totalFields) * 100) : 0;

  return {
    totalFields,
    activeFields,
    usageRate, // "80% hiệu suất"
    todayOrdersCount,
    todayOrdersChangePct: pctChange(todayOrdersCount, yesterdayOrdersCount),
    pendingOrdersCount,
    todayRevenue: todayRevenueAgg[0]?.total || 0,
    monthRevenue: monthRevenueAgg[0]?.total || 0,
    // % thay đổi doanh thu có thể tính tương tự bằng cách so với ngày/tháng trước,
    // lược bớt ở đây để giữ ví dụ gọn — nhân bản logic pctChange() ở trên khi cần.
  };
}

async function getRevenueChartData(ownerId, rangeInDays) {
  const now = endOfDay(new Date());
  const from = startOfDay(new Date());
  from.setDate(from.getDate() - (rangeInDays - 1));

  const rows = await Order.aggregate([
    {
      $match: {
        ownerId,
        status: { $in: REVENUE_STATUSES },
        createdAt: { $gte: from, $lte: now },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        revenue: { $sum: '$totalPrice' },
        orderCount: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  // Điền đủ các ngày không có đơn để đường biểu đồ không bị đứt quãng
  const byDate = new Map(rows.map((r) => [r._id, r]));
  const labels = [];
  const revenueSeries = [];
  const orderCountSeries = [];
  for (let i = 0; i < rangeInDays; i++) {
    const d = new Date(from);
    d.setDate(from.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const found = byDate.get(key);
    labels.push(d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }));
    revenueSeries.push(found?.revenue || 0);
    orderCountSeries.push(found?.orderCount || 0);
  }

  return { labels, revenueSeries, orderCountSeries };
}

async function getOrderClassificationData(ownerId, period) {
  const now = new Date();
  let from;
  if (period === 'day') from = startOfDay(now);
  else if (period === 'week') {
    from = startOfDay(now);
    from.setDate(from.getDate() - 7);
  } else {
    from = startOfMonth(now);
  }

  const rows = await Order.aggregate([
    { $match: { ownerId, createdAt: { $gte: from } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const countByStatus = Object.fromEntries(rows.map((r) => [r._id, r.count]));
  const total = rows.reduce((sum, r) => sum + r.count, 0);

  const STATUS_LABELS = {
    confirmed: 'Đã xác nhận',
    completed: 'Đã hoàn thành',
    pending: 'Chờ duyệt',
    cancelled: 'Đã hủy',
  };
  const STATUS_COLORS = {
    confirmed: '#2563eb',
    completed: '#16a34a',
    pending: '#f59e0b',
    cancelled: '#ef4444',
  };

  const items = Object.keys(STATUS_LABELS).map((status) => {
    const count = countByStatus[status] || 0;
    return {
      status,
      label: STATUS_LABELS[status],
      color: STATUS_COLORS[status],
      count,
      percent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    };
  });

  const cancelledCount = countByStatus['cancelled'] || 0;
  const cancelRate = total > 0 ? Math.round((cancelledCount / total) * 1000) / 10 : 0;

  return { items, total, cancelRate };
}