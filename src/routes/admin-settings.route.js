
const {
  renderAdminSettings,
  getAdminProfile,
  updateAdminProfile,
  changeAdminPassword
} = require('../controllers/admin-settings.controller');

const {
  verifyRole
} = require('../middleware/auth.middleware.js');

async function adminSettingsRoutes(fastify) {
  const adminOnly = {
    preHandler: [verifyRole('admin')]
  };

  // Trang cài đặt tài khoản Admin
  fastify.get(
    '/admin/settings',
    adminOnly,
    renderAdminSettings
  );

  // Lấy hồ sơ Admin đang đăng nhập
  fastify.get(
    '/api/admin/settings/profile',
    adminOnly,
    getAdminProfile
  );

  // Cập nhật họ tên, email, số điện thoại
  fastify.put(
    '/api/admin/settings/profile',
    adminOnly,
    updateAdminProfile
  );

  // Đổi mật khẩu
  fastify.put(
    '/api/admin/settings/password',
    adminOnly,
    changeAdminPassword
  );
}

module.exports = adminSettingsRoutes;