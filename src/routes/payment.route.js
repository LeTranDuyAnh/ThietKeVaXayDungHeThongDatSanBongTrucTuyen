const { verifyJWT } = require('../middleware/auth.middleware');
const paymentController = require('../controllers/payment.controller');

async function paymentRoutes(fastify, options) {

  const verifyToken = async (request, reply) => {
    await verifyJWT(request, reply);
  };

  fastify.get(
    '/payment/:bookingCode',
    async (request, reply) => {

      try {

        const bookingCode =
          String(
            request.params?.bookingCode || ''
          )
            .trim()
            .toUpperCase();

        const invalidValues = new Set([
          '',
          'UNDEFINED',
          'NULL',
          'NAN'
        ]);

        if (
          !bookingCode ||
          invalidValues.has(bookingCode)
        ) {
          return reply
            .code(400)
            .send(
              'Mã booking không hợp lệ!'
            );
        }

        const isValidBookingCode =
          /^BKC\d{5}$/.test(
            bookingCode
          );

        if (!isValidBookingCode) {
          return reply
            .code(400)
            .send(
              'Mã booking không đúng định dạng! Mã phải có dạng BKC00001.'
            );
        }

        // --------------------------------------------------------
        // RENDER PAYMENT PAGE
        // --------------------------------------------------------

        return reply.view(
          'payment.pug',
          {
            title:
              'Thanh toán đặt sân - SportHub',

            bookingCode
          }
        );

      } catch (error) {

        request.log.error(
          error,
          'Lỗi tải trang thanh toán'
        );

        return reply
          .code(500)
          .send(
            'Lỗi tải trang thanh toán'
          );
      }
    }
  );

  fastify.get(
    '/api/customer/bookings/:bookingCode/payment',
    {
      preHandler: verifyToken
    },
    paymentController.getPaymentBooking
  );

  // ============================================================
  // VALIDATE VOUCHER
  //
  // POST:
  // /api/customer/bookings/BKC00001/voucher
  // ============================================================

  fastify.post(
    '/api/customer/bookings/:bookingCode/voucher',
    {
      preHandler: verifyToken
    },
    paymentController.validateVoucher
  );


  fastify.get(
    '/api/customer/bookings/:bookingCode/status',
    {
      preHandler: verifyToken
    },
    paymentController.getCustomerBookingStatus
  );


  fastify.post(
    '/api/customer/bookings/:bookingCode/payment',
    {
      preHandler: verifyToken
    },
    paymentController.submitPayment
  );
}

module.exports = paymentRoutes;