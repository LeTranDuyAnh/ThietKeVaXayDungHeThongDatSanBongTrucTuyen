const {
  getAreas,
  getAreasApi,
  createArea,
  updateArea,
  deleteArea
} = require('../controllers/admin-areas.controller.js');

const authMiddleware =
  require('../middleware/auth.middleware.js');

async function adminAreaRoutes(fastify, options) {

  // ==========================================
  // GIAO DIỆN QUẢN LÝ KHU VỰC
  // ==========================================
  fastify.get(
    '/admin/areas',
    {
      preHandler:
        authMiddleware.verifyRole('admin')
    },
    getAreas
  );


  // URL tương thích cũ: thao tác tạo/sửa hiện nằm trong modal tại /admin/areas.
  fastify.get(
    '/admin/areas/create',
    { preHandler: authMiddleware.verifyRole('admin') },
    async (request, reply) => reply.redirect('/admin/areas')
  );

  fastify.get(
    '/admin/areas/:id/edit',
    { preHandler: authMiddleware.verifyRole('admin') },
    async (request, reply) => reply.redirect('/admin/areas')
  );


  // ==========================================
  // API - LẤY DANH SÁCH KHU VỰC
  // ==========================================
  fastify.get(
    '/api/admin/areas',
    {
      preHandler:
        authMiddleware.verifyRole('admin')
    },
    getAreasApi
  );


  // ==========================================
  // API - THÊM KHU VỰC
  // ==========================================
  fastify.post(
    '/api/admin/areas',
    {
      preHandler:
        authMiddleware.verifyRole('admin')
    },
    createArea
  );


  // ==========================================
  // API - SỬA KHU VỰC
  // ==========================================
  fastify.put(
    '/api/admin/areas/:id',
    {
      preHandler:
        authMiddleware.verifyRole('admin')
    },
    updateArea
  );

  fastify.delete(
    '/api/admin/areas/:id',
    {
      preHandler:
        authMiddleware.verifyRole('admin')
    },
    deleteArea
  );
}

module.exports = adminAreaRoutes;