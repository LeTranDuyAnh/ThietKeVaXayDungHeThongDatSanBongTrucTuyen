
const {
  renderOwnerSettings,
  updateOwnerProfile,
  changeOwnerPassword
} = require('../controllers/owner-settings.controller');

const {
  verifyJWT,
  verifyRole
} = require('../middleware/auth.middleware');

async function ownerSettingsRoutes(fastify) {
  const ownerOnly = {
    preHandler: [verifyJWT, verifyRole('owner')]
  };

  // Hiển thị trang cài đặt
  fastify.get('/owner/settings', ownerOnly, renderOwnerSettings);

  // Cập nhật thông tin cá nhân
  fastify.post(
    '/owner/settings/profile',
    ownerOnly,
    updateOwnerProfile
  );

  // Đổi mật khẩu
  fastify.post(
    '/owner/settings/password',
    ownerOnly,
    changeOwnerPassword
  );
}

module.exports = ownerSettingsRoutes;