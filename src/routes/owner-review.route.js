const {
  renderOwnerReviews,
  updateReviewStatus,
  getReviewDetail
} = require('../controllers/owner-review.controller');

const {
  verifyRole
} = require('../middleware/auth.middleware');


async function ownerReviewRoutes(fastify) {

  // ========================================================
  // OWNER - QUẢN LÝ ĐÁNH GIÁ
  // ========================================================

  fastify.get(
    '/owner/review',
    {
      preHandler: verifyRole('owner')
    },
    renderOwnerReviews
  );


  // ========================================================
  // OWNER - XEM CHI TIẾT ĐÁNH GIÁ
  // ========================================================

  fastify.get(
    '/owner/review/:reviewId',
    {
      preHandler: verifyRole('owner')
    },
    getReviewDetail
  );


  // ========================================================
  // OWNER - ẨN / HIỆN ĐÁNH GIÁ
  // ========================================================

  fastify.patch(
    '/owner/review/:reviewId/status',
    {
      preHandler: verifyRole('owner')
    },
    updateReviewStatus
  );
}


module.exports = ownerReviewRoutes;