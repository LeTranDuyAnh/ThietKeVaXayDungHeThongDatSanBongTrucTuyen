const { verifyJWT } = require('../middleware/auth.middleware');
const bookingController = require('../controllers/booking.controller');
const homeController = require('../controllers/home.controller');

async function bookingRoutes(fastify, options) {

  const verifyToken = async (request, reply) => {
    await verifyJWT(request, reply);
  };

  fastify.get('/booking', homeController.getSearchPage);

  fastify.get(
    '/booking/:id',
    bookingController.renderBookingDetail
  );

  fastify.get(
    '/api/bookings/slots',
    bookingController.getBookingSlots
  );

  fastify.post(
    '/api/bookings',
    {
      preHandler: verifyToken
    },
    bookingController.createBooking
  );

  fastify.get(
    '/api/bookings/:id/holding',
    {
      preHandler: verifyToken
    },
    bookingController.getBookingHoldingStatus
  );

  fastify.patch(
    '/api/bookings/:id/release',
    {
      preHandler: verifyToken
    },
    bookingController.cancelBooking
  );

}

module.exports = bookingRoutes;