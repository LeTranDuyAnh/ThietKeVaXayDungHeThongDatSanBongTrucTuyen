const { verifyJWT } = require('../middleware/auth.middleware');
const customerController = require('../controllers/customer.controller');
const customerFavoritesController = require('../controllers/customer-favorites.controller');

async function customerRoutes(fastify, options) {

  const verifyToken = async (
    request,
    reply
  ) => {
    await verifyJWT(
      request,
      reply
    );
  };

  fastify.get(
    '/profile',
    { preHandler: verifyToken },
    customerController.renderCustomerProfile
  );

  fastify.get(
    '/api/customer/profile',
    { preHandler: verifyToken },
    customerController.getCustomerProfile
  );

  fastify.patch(
    '/api/customer/profile',
    { preHandler: verifyToken },
    customerController.updateCustomerProfile
  );

  fastify.get(
    '/customer/my-bookings',
    async (request, reply) => {
      try {
        return reply.view(
          'customer-bookings.pug',
          {
            title:
              'Lịch sử đặt sân - SportHub'
          }
        );
      } catch (error) {
        request.log.error(
          error,
          '[CUSTOMER ROUTE] Lỗi mở trang my-bookings'
        );
        return reply
          .code(500)
          .send({
            success: false,
            error:
              'Không thể mở trang lịch sử đặt sân.'
          });
      }
    }
  );

  fastify.get(
    '/api/customer/favorites',
    { preHandler: verifyToken },
    customerFavoritesController.getFavorites
  );

  fastify.put(
    '/api/customer/favorites',
    { preHandler: verifyToken },
    customerFavoritesController.saveFavorites
  );

  fastify.get(
    '/customer/favorites',
    { preHandler: verifyToken },
    async (request, reply) => reply.view(
      'customer-favorites.pug',
      { title: 'Sân yêu thích - SportHub', activePage: 'favorites' }
    )
  );

  fastify.get(
    '/api/customer/bookings',
    {
      preHandler:
        verifyToken
    },
    customerController.getCustomerBookings
  );


  fastify.patch(
    '/api/customer/bookings/:id/cancel',
    {
      preHandler:
        verifyToken
    },
    customerController.cancelCustomerBooking
  );

}

module.exports = customerRoutes;