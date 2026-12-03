const {
  register,
  login,
  resetPasswordByPhoneAndName
} = require('../controllers/auth.controller');
const User = require('../models/user.model');
const { verifyJWT } = require('../middleware/auth.middleware');

async function authRoutes(fastify, options) {
  fastify.post(
    '/api/auth/register',
    register
  );

  fastify.post(
    '/api/auth/login',
    login
  );

  fastify.post(
    '/api/auth/forgot-password',
    resetPasswordByPhoneAndName
  );

  // =========================
  // LOGOUT
  // =========================
  fastify.post(
    '/api/auth/logout',
    { preHandler: verifyJWT },
    async (request, reply) => {
      try {
        await User.updateOne(
          { _id: request.user.id },
          { $inc: { tokenVersion: 1 } }
        );

        reply.clearCookie('token', {
          path: '/'
        });

        return reply.send({
          success: true,
          message: 'Đăng xuất thành công'
        });
      } catch (error) {
        request.log.error(error);

        return reply.code(500).send({
          success: false,
          message: 'Không thể đăng xuất'
        });
      }
    }
  );

  fastify.get(
    '/auth',
    async (request, reply) => {
      return reply.view('auth.pug');
    }
  );

  fastify.get(
    '/forgot-password',
    async (request, reply) => {
      return reply.view('forgot-password.pug', {
        title: 'Quên mật khẩu - SportHub'
      });
    }
  );
}

module.exports = authRoutes;