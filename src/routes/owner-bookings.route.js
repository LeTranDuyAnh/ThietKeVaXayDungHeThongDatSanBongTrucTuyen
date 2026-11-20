const {
  getOwnerBookings,
  getOwnerBookingNotifications,
  getOwnerBookingDetail,
  updateBookingStatus,
  getOwnerBookingStats
} = require('../controllers/owner-bookings.controller');

const {
  verifyRole
} = require('../middleware/auth.middleware');

async function ownerBookingsRoutes(fastify, options) {

  // Tất cả route đều dành cho owner
  fastify.addHook(
    'preHandler',
    verifyRole('owner')
  );

  // ================================
  // TRANG QUẢN LÝ ĐƠN ĐẶT SÂN
  // ================================
  fastify.get(
    '/owner/orders',
    getOwnerBookings
  );

  // ================================
  // THỐNG KÊ BOOKING
  // ================================
  fastify.get(
    '/api/owner/bookings/stats',
    getOwnerBookingStats
  );

  fastify.get(
    '/api/owner/bookings/notifications',
    getOwnerBookingNotifications
  );

  // ================================
  // API DANH SÁCH BOOKING
  // ================================
  fastify.get(
    '/api/owner/bookings',
    getOwnerBookings
  );

  // ================================
  // CHI TIẾT BOOKING
  // ================================
  fastify.get(
    '/api/owner/bookings/:id',
    getOwnerBookingDetail
  );

  // ================================
  // DUYỆT / HỦY BOOKING
  // ================================
  fastify.patch(
    '/api/owner/bookings/:id/status',
    updateBookingStatus
  );
}

module.exports = ownerBookingsRoutes;