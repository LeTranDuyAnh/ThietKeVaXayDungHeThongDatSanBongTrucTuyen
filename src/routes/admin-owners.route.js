const {
  getOwners,
  getOwnersApi,
  getOwnerDetailApi,
  showCreateOwner,
  createOwner,
  showEditOwner,
  updateOwner,
  updateOwnerStatus,
  deleteOwner
} = require('../controllers/admin-owners.controller.js');

const authMiddleware = require('../middleware/auth.middleware.js');

async function adminOwnersRoutes(fastify, options) {
  // =========================================
  // GIAO DIỆN QUẢN LÝ CHỦ SÂN
  // =========================================

  fastify.get(
    '/admin/owners',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    getOwners
  );

  // =========================================
  // GIAO DIỆN THÊM CHỦ SÂN
  // =========================================

  fastify.get(
    '/admin/owners/create',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    showCreateOwner
  );

  // =========================================
  // GIAO DIỆN CHỈNH SỬA CHỦ SÂN
  // =========================================

  fastify.get(
    '/admin/owners/:id/edit',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    showEditOwner
  );

  // =========================================
  // API DANH SÁCH CHỦ SÂN
  // GET /api/admin/owners
  // =========================================

  fastify.get(
    '/api/admin/owners',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    getOwnersApi
  );

  // =========================================
  // API CHI TIẾT CHỦ SÂN CHO MODAL
  // GET /api/admin/owners/:id
  // =========================================

  fastify.get(
    '/api/admin/owners/:id',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    getOwnerDetailApi
  );

  // =========================================
  // API TẠO CHỦ SÂN
  // =========================================

  fastify.post(
    '/api/admin/owners',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    createOwner
  );

  // =========================================
  // API CẬP NHẬT CHỦ SÂN
  // =========================================

  fastify.put(
    '/api/admin/owners/:id',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    updateOwner
  );

  // =========================================
  // API CẬP NHẬT TRẠNG THÁI
  // =========================================

  fastify.patch(
    '/api/admin/owners/:id/status',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    updateOwnerStatus
  );

  // =========================================
  // API XÓA CHỦ SÂN
  // =========================================

  fastify.delete(
    '/api/admin/owners/:id',
    {
      preHandler: authMiddleware.verifyRole('admin')
    },
    deleteOwner
  );
}

module.exports = adminOwnersRoutes;