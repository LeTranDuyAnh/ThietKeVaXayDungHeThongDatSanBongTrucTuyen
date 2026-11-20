const {
  verifyRole
} = require('../middleware/auth.middleware');

const {
  getUsers,
  createUserByAdmin,
  updateUser,
  deleteUser,
  getAdminPageData
} = require('../controllers/admin.controller');

const {
  getAdminStats
} = require('../controllers/stats.controller');

async function adminRoutes(fastify, options) {

  fastify.get(
    '/api/admin/users',
    {
      preHandler: verifyRole('admin')
    },
    getUsers
  );


  // =========================================================
  // API - THỐNG KÊ ADMIN
  // =========================================================
  fastify.get(
    '/api/admin/stats',
    {
      preHandler: verifyRole('admin')
    },
    getAdminStats
  );


  // =========================================================
  // API - THÊM USER / CHỦ SÂN
  // =========================================================
  fastify.post(
    '/api/admin/users',
    {
      preHandler: verifyRole('admin')
    },
    createUserByAdmin
  );


  // =========================================================
  // API - CẬP NHẬT USER / CHỦ SÂN
  // =========================================================
  fastify.put(
    '/api/admin/users/:id',
    {
      preHandler: verifyRole('admin')
    },
    updateUser
  );


  // =========================================================
  // API - XÓA USER / CHỦ SÂN
  // =========================================================
  fastify.delete(
    '/api/admin/users/:id',
    {
      preHandler: verifyRole('admin')
    },
    deleteUser
  );


  // =========================================================
  // ADMIN DASHBOARD
  // =========================================================
  fastify.get(
    '/admin',
    {
      preHandler: verifyRole('admin')
    },
    async (request, reply) => {

      try {

        const pageData =
          await getAdminPageData();


        return reply.view(
          'admin-dashboard.pug',
          {

            // Thông tin admin đang đăng nhập
            user:
              request.user,

            // 5 chủ sân mới nhất
            owners:
              pageData.owners || [],

            // Danh sách sân
            yards:
              pageData.yards || [],

            // Tổng số chủ sân
            totalOwners:
              pageData.totalOwners || 0,

            totalAreas:
              pageData.totalAreas || 0,

            totalYards:
              pageData.totalYards || 0,

            totalAdmins:
              pageData.totalAdmins || 0,

            headerTitle: 'Admin Dashboard - SportHub',

            // Giữ lại để tương thích với admin.pug
            users:
              pageData.owners || []

          }
        );

      } catch (error) {

        request.log.error(
          {
            error
          },
          'ADMIN PAGE ERROR'
        );


        return reply.view(
          'admin-dashboard.pug',
          {

            user:
              request.user,

            owners: [],

            yards: [],

            totalOwners: 0,

            totalAreas: 0,

            totalYards: 0,

            totalAdmins: 0,

            headerTitle: 'Admin Dashboard - SportHub',

            users: []

          }
        );

      }

    }
  );

}

module.exports =
  adminRoutes;