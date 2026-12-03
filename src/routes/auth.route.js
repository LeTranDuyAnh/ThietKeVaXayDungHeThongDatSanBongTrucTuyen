const {
  register,
  login,
  resetPasswordByPhoneAndName
} = require('../controllers/auth.controller');
const User = require('../models/user.model');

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
    async (request, reply) => {
      try {
        if (request.user?.id) {
          await User.updateOne(
            { _id: request.user.id },
            { $inc: { tokenVersion: 1 } }
          ).catch(() => {});
        }

        reply.clearCookie('token', {
          path: '/',
          httpOnly: true,
          sameSite: 'lax'
        });

        return reply.send({
          success: true,
          message: 'Đăng xuất thành công'
        });
      } catch (error) {
        request.log.error(error);

        reply.clearCookie('token', {
          path: '/',
          httpOnly: true,
          sameSite: 'lax'
        });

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