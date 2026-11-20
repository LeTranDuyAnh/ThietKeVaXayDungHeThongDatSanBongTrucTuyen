
const {
  renderOwnerDashboard,
  getOwnerDashboardApi,
  renderOwnerReport,
  getOwnerReportApi
} = require('../controllers/owner-dashboard.controller');

// Sửa đường dẫn này nếu verifyJWT nằm ở vị trí khác
// trong dự án của bạn.
const { verifyJWT } = require('../middleware/auth.middleware');

async function ownerDashboardRoutes(fastify) {
  // Trang tổng quan chủ sân
  fastify.get('/owner/dashboard', {
    preHandler: verifyJWT
  }, renderOwnerDashboard);

  // API cập nhật số liệu dashboard
  fastify.get('/api/owner/dashboard', {
    preHandler: verifyJWT
  }, getOwnerDashboardApi);

  fastify.get('/bao-cao', { preHandler: verifyJWT }, renderOwnerReport);
  fastify.get('/api/owner/report', { preHandler: verifyJWT }, getOwnerReportApi);
}

module.exports = ownerDashboardRoutes;