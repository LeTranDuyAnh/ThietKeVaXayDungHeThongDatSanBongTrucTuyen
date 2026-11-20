const { verifyJWT } = require('../middleware/auth.middleware');
const voucherController = require('../controllers/voucher.controller');

async function voucherRoutes(fastify, options) {

  // =========================================================
  // Middleware xác thực JWT
  // =========================================================
  const verifyToken = async (request, reply) => {
    await verifyJWT(request, reply);
  };


  // =========================================================
  // 1. Lấy danh sách voucher đang hoạt động
  //
  // GET /api/vouchers
  //
  // Có thể lọc theo sân:
  //
  // GET /api/vouchers?yardId=SAN001
  // =========================================================
  fastify.get(
    '/api/vouchers',
    {
      preHandler: verifyToken
    },
    voucherController.getAvailableVouchers
  );


  // =========================================================
  // 3. Khách hàng lưu voucher vào ví
  //
  // POST /api/vouchers/claim
  //
  // Body:
  //
  // {
  //   "code": "GIAM500K"
  // }
  // =========================================================
  fastify.post(
    '/api/vouchers/claim',
    {
      preHandler: verifyToken
    },
    voucherController.claimVoucher
  );


  // =========================================================
  // 4. Lấy danh sách voucher trong ví của khách hàng
  //
  // GET /api/customer/vouchers
  //
  // Có thể lọc theo sân:
  //
  // GET /api/customer/vouchers?yardId=SAN001
  // =========================================================
  fastify.get(
    '/api/customer/vouchers',
    {
      preHandler: verifyToken
    },
    voucherController.getMyVouchers
  );


  // =========================================================
  // 5. Kiểm tra và tính giảm giá voucher
  //
  // POST /api/vouchers/apply
  //
  // Body:
  //
  // {
  //   "userVoucherId": "...",
  //   "orderAmount": 500000,
  //   "yardId": "SAN001"
  // }
  //
  // Controller chỉ kiểm tra + tính tiền.
  // Không đánh dấu voucher đã dùng.
  // =========================================================
  fastify.post(
    '/api/vouchers/apply',
    {
      preHandler: verifyToken
    },
    voucherController.applyVoucher
  );

}

module.exports = voucherRoutes;
