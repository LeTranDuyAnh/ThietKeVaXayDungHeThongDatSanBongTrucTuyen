const {
  renderOwnerCustomers,
  renderOwnerCustomersDetail,
  getOwnerCustomerYards,
  getCustomersByYard
} = require('../controllers/owner-customers.controller');

const {
  verifyRole
} = require('../middleware/auth.middleware.js');

async function ownerCustomersRoutes(fastify, options) {
  // ==========================================
  // 1. GIAO DIỆN QUẢN LÝ KHÁCH HÀNG
  // ==========================================
  fastify.get(
    '/owner/customer',
    {
      preHandler: verifyRole('owner')
    },
    renderOwnerCustomers
  );

  // Hỗ trợ cả đường dẫn số nhiều.
  fastify.get(
    '/owner/customers',
    {
      preHandler: verifyRole('owner')
    },
    renderOwnerCustomers
  );

  // Trang khách hàng của một cơ sở: /owner/customers/SAN006
  fastify.get(
    '/owner/customers/:yardId',
    {
      preHandler: verifyRole('owner')
    },
    renderOwnerCustomersDetail
  );

  // ==========================================
  // 2. DANH SÁCH CƠ SỞ CỦA CHỦ SÂN
  // ==========================================
  fastify.get(
    '/api/owner/customers',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerCustomerYards
  );

  // ==========================================
  // 3. KHÁCH HÀNG THEO CƠ SỞ
  // Ví dụ: /api/owner/customers/SAN006
  // ==========================================
  fastify.get(
    '/api/owner/customers/:yardId',
    {
      preHandler: verifyRole('owner')
    },
    getCustomersByYard
  );
}

module.exports = ownerCustomersRoutes;