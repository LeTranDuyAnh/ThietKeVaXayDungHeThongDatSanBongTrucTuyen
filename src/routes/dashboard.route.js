const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboard.controller');
// const { requireAuth } = require('../middlewares/auth'); // middleware xác thực có sẵn của bạn

// Trang dashboard (render Pug)
router.get('/dashboard', /* requireAuth, */ dashboardController.renderDashboard);

// API JSON cho các bộ lọc (Hôm nay / 7 ngày / 30 ngày / Tháng này, và các tab trong "Phân loại đơn đặt")
router.get('/api/dashboard/overview', /* requireAuth, */ dashboardController.getOverview);
router.get('/api/dashboard/revenue-chart', /* requireAuth, */ dashboardController.getRevenueChart);
router.get(
  '/api/dashboard/order-classification',
  /* requireAuth, */ dashboardController.getOrderClassification
);

module.exports = router;