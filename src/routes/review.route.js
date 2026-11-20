const {
  verifyJWT
} = require('../middleware/auth.middleware');

const reviewController =
  require('../controllers/review.controller');

async function reviewRoutes(
  fastify,
  options
) {
  /* ========================================================
   * GET MY REVIEWS
   *
   * GET /api/customer/reviews
   * ======================================================== */

  fastify.get(
    '/api/customer/reviews',
    {
      preHandler: verifyJWT
    },
    reviewController.getMyReviews
  );

  fastify.get(
    '/api/customer/reviews/my',
    {
      preHandler: verifyJWT
    },
    reviewController.getMyReviews
  );

  /* ========================================================
   * GET REVIEW OF ONE BOOKING
   *
   * GET
   * /api/customer/reviews/booking/BK001
   * ======================================================== */

  fastify.get(
    '/api/customer/reviews/booking/:bookingId',
    {
      preHandler: verifyJWT
    },
    reviewController.getBookingReview
  );

  /* ========================================================
   * CREATE REVIEW
   *
   * POST
   * /api/customer/reviews
   *
   * Body:
   *
   * {
   *   bookingId: "BK001",
   *   rating: 5,
   *   comment: "..."
   * }
   * ======================================================== */

  fastify.post(
    '/api/customer/reviews',
    {
      preHandler: verifyJWT
    },
    reviewController.createReview
  );
}

module.exports =
  reviewRoutes