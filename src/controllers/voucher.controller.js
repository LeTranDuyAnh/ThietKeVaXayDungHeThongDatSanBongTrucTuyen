const Voucher = require('../models/voucher.model');
const UserVoucher = require('../models/user-voucher.model');


// ============================================================
// Lấy userId từ JWT
// ============================================================
function getUserId(request) {
  const user = request.user || {};

  return String(
    user.userId ||
    user.id ||
    user._id ||
    user.sub ||
    ''
  ).trim();
}


// ============================================================
// Kiểm tra voucher còn hiệu lực
// ============================================================
function validateVoucher(voucher, now = new Date()) {

  if (!voucher) {
    return {
      valid: false,
      error: 'Voucher không tồn tại.'
    };
  }

  // Kiểm tra trạng thái
  if (voucher.status !== 'active') {
    return {
      valid: false,
      error: 'Voucher đã bị ngừng hoạt động.'
    };
  }

  // Kiểm tra ngày
  if (!voucher.startDate || !voucher.endDate) {
    return {
      valid: false,
      error: 'Voucher chưa được cấu hình thời gian áp dụng.'
    };
  }

  const startDate = new Date(voucher.startDate);
  const endDate = new Date(voucher.endDate);

  if (Number.isNaN(startDate.getTime())) {
    return {
      valid: false,
      error: 'Ngày bắt đầu voucher không hợp lệ.'
    };
  }

  if (Number.isNaN(endDate.getTime())) {
    return {
      valid: false,
      error: 'Ngày kết thúc voucher không hợp lệ.'
    };
  }

  if (now < startDate) {
    return {
      valid: false,
      error: 'Voucher chưa đến thời gian sử dụng.'
    };
  }

  if (now > endDate) {
    return {
      valid: false,
      error: 'Voucher đã hết hạn.'
    };
  }

  // Kiểm tra số lượng
  const quantity = Number(voucher.quantity || 0);
  const usedCount = Number(voucher.usedCount || 0);

  if (usedCount >= quantity) {
    return {
      valid: false,
      error: 'Voucher đã hết lượt sử dụng.'
    };
  }

  return {
    valid: true,
    error: null
  };
}


// ============================================================
// Controller
// ============================================================
const voucherController = {

  // ==========================================================
  // 1. Lấy danh sách voucher đang hoạt động
  //
  // GET /api/vouchers
  //
  // GET /api/vouchers?yardId=SAN001
  // ==========================================================
  async getAvailableVouchers(request, reply) {

    try {

      const now = new Date();

      const yardId = String(
        request.query?.yardId || ''
      ).trim();

      const filter = {
        status: 'active',

        startDate: {
          $lte: now
        },

        endDate: {
          $gte: now
        },

        $expr: {
          $lt: [
            '$usedCount',
            '$quantity'
          ]
        }
      };

      // Nếu có yardId thì chỉ lấy voucher của sân đó
      if (yardId) {
        filter.yardId = yardId;
      }

      const vouchers = await Voucher
        .find(filter)
        .sort({
          endDate: 1,
          createdAt: -1
        })
        .lean();

      return reply.send({
        success: true,
        vouchers
      });

    } catch (error) {

      console.error(
        '[VOUCHER CONTROLLER] getAvailableVouchers:',
        error
      );

      return reply.code(500).send({
        success: false,
        error:
          'Không thể lấy danh sách voucher: ' +
          error.message
      });
    }
  },


  // ==========================================================
  // 3. Khách hàng lưu voucher vào ví
  //
  // POST /api/vouchers/claim
  //
  // Body:
  // {
  //   "code": "GIAM500K"
  // }
  // ==========================================================
  async claimVoucher(request, reply) {

    try {

      const userId = getUserId(request);

      const code = String(
        request.body?.code || ''
      )
        .trim()
        .toUpperCase();


      // ------------------------------------------------------
      // Kiểm tra user
      // ------------------------------------------------------
      if (!userId) {

        return reply.code(401).send({
          success: false,
          error: 'Không xác định được người dùng.'
        });
      }


      // ------------------------------------------------------
      // Kiểm tra code
      // ------------------------------------------------------
      if (!code) {

        return reply.code(400).send({
          success: false,
          error: 'Vui lòng nhập mã voucher!'
        });
      }


      // ------------------------------------------------------
      // Tìm voucher
      // ------------------------------------------------------
      const now = new Date();
      const voucher = await Voucher.findOne({
        code,
        status: 'active',
        startDate: { $lte: now },
        endDate: { $gte: now },
        $expr: { $lt: ['$usedCount', '$quantity'] }
      }).sort({ endDate: 1 });


      if (!voucher) {

        return reply.code(404).send({
          success: false,
          error: 'Mã voucher không tồn tại!'
        });
      }


      // ------------------------------------------------------
      // Kiểm tra voucher
      // ------------------------------------------------------
      const validation = validateVoucher(voucher);

      if (!validation.valid) {

        return reply.code(400).send({
          success: false,
          error: validation.error
        });
      }


      // ------------------------------------------------------
      // Kiểm tra user đã lưu voucher chưa
      // ------------------------------------------------------
      const existingUserVoucher =
        await UserVoucher.findOne({
          userId,
          voucherId: voucher._id
        });


      if (existingUserVoucher) {

        return reply.code(409).send({
          success: false,
          error:
            'Bạn đã lưu voucher này trong ví rồi!'
        });
      }


      // ------------------------------------------------------
      // Tạo UserVoucher
      // ------------------------------------------------------
      const userVoucher =
        await UserVoucher.create({
          userId,
          voucherId: voucher._id,
          isUsed: false
        });


      return reply.code(201).send({

        success: true,

        message:
          'Lưu voucher vào ví thành công!',

        userVoucher: {
          _id: userVoucher._id,
          userId: userVoucher.userId,
          voucherId: userVoucher.voucherId,
          isUsed: userVoucher.isUsed,
          assignedAt: userVoucher.assignedAt
        },

        voucher: {
          _id: voucher._id,
          code: voucher.code,
          ownerId: voucher.ownerId,
          yardId: voucher.yardId,
          discountValue: voucher.discountValue,
          quantity: voucher.quantity,
          usedCount: voucher.usedCount,
          startDate: voucher.startDate,
          endDate: voucher.endDate,
          status: voucher.status
        }
      });

    } catch (error) {

      console.error(
        '[VOUCHER CONTROLLER] claimVoucher:',
        error
      );


      // MongoDB duplicate key
      if (error.code === 11000) {

        return reply.code(409).send({
          success: false,
          error:
            'Bạn đã lưu voucher này trong ví rồi!'
        });
      }


      return reply.code(500).send({
        success: false,
        error:
          'Lỗi server khi lưu voucher: ' +
          error.message
      });
    }
  },


  // ==========================================================
  // 4. Lấy voucher trong ví của khách hàng
  //
  // GET /api/customer/vouchers
  //
  // GET /api/customer/vouchers?yardId=SAN001
  // ==========================================================
  async getMyVouchers(request, reply) {

    try {

      const userId = getUserId(request);

      if (!userId) {

        return reply.code(401).send({
          success: false,
          error: 'Không xác định được người dùng.'
        });
      }


      const yardId = String(
        request.query?.yardId || ''
      ).trim();


      // ------------------------------------------------------
      // Lấy voucher của user
      // ------------------------------------------------------
      const userVouchers =
        await UserVoucher
          .find({
            userId,
            isUsed: false
          })
          .populate('voucherId')
          .sort({
            assignedAt: -1
          })
          .lean();


      const now = new Date();


      // ------------------------------------------------------
      // Xử lý dữ liệu trả về
      // ------------------------------------------------------
      const vouchers = userVouchers
        .filter(item => {

          const voucher = item.voucherId;

          if (!voucher) {
            return false;
          }

          // Nếu có yardId thì chỉ lấy voucher của sân đó
          if (
            yardId &&
            String(voucher.yardId) !== yardId
          ) {
            return false;
          }

          return true;
        })
        .map(item => {

          const voucher = item.voucherId;

          const validation =
            validateVoucher(
              voucher,
              now
            );


          return {

            userVoucherId:
              item._id,

            userId:
              item.userId,

            voucherId:
              voucher._id,

            isUsed:
              item.isUsed,

            assignedAt:
              item.assignedAt,

            voucher: {

              _id:
                voucher._id,

              code:
                voucher.code,

              ownerId:
                voucher.ownerId,

              yardId:
                voucher.yardId,

              discountValue:
                voucher.discountValue,

              quantity:
                voucher.quantity,

              usedCount:
                voucher.usedCount,

              startDate:
                voucher.startDate,

              endDate:
                voucher.endDate,

              status:
                voucher.status
            },

            available:
              validation.valid,

            unavailableReason:
              validation.valid
                ? null
                : validation.error
          };
        });


      return reply.send({

        success: true,

        vouchers
      });

    } catch (error) {

      console.error(
        '[VOUCHER CONTROLLER] getMyVouchers:',
        error
      );

      return reply.code(500).send({
        success: false,
        error:
          'Lỗi lấy danh sách voucher: ' +
          error.message
      });
    }
  },


  // ==========================================================
  // 5. Kiểm tra và tính giảm giá
  //
  // POST /api/vouchers/apply
  //
  // Body:
  // {
  //   "userVoucherId": "...",
  //   "orderAmount": 500000,
  //   "yardId": "SAN001"
  // }
  //
  // LƯU Ý:
  // API này KHÔNG đánh dấu voucher đã dùng.
  // ==========================================================
  async applyVoucher(request, reply) {

    try {

      const userId = getUserId(request);


      const userVoucherId =
        String(
          request.body?.userVoucherId || ''
        ).trim();


      const orderAmount =
        Number(
          request.body?.orderAmount
        );


      const yardId =
        String(
          request.body?.yardId || ''
        ).trim();


      // ------------------------------------------------------
      // Kiểm tra user
      // ------------------------------------------------------
      if (!userId) {

        return reply.code(401).send({
          success: false,
          error: 'Không xác định được người dùng.'
        });
      }


      // ------------------------------------------------------
      // Kiểm tra userVoucherId
      // ------------------------------------------------------
      if (!userVoucherId) {

        return reply.code(400).send({
          success: false,
          error:
            'Thiếu userVoucherId.'
        });
      }


      // ------------------------------------------------------
      // Kiểm tra orderAmount
      // ------------------------------------------------------
      if (
        !Number.isFinite(orderAmount) ||
        orderAmount <= 0
      ) {

        return reply.code(400).send({
          success: false,
          error:
            'Số tiền đơn hàng không hợp lệ.'
        });
      }


      // ------------------------------------------------------
      // Kiểm tra yardId
      // ------------------------------------------------------
      if (!yardId) {

        return reply.code(400).send({
          success: false,
          error:
            'Thiếu yardId của sân đang đặt.'
        });
      }


      // ------------------------------------------------------
      // Lấy UserVoucher
      // ------------------------------------------------------
      const userVoucher =
        await UserVoucher
          .findOne({
            _id: userVoucherId,
            userId
          })
          .populate('voucherId');


      if (!userVoucher) {

        return reply.code(404).send({
          success: false,
          error:
            'Không tìm thấy voucher trong ví của bạn.'
        });
      }


      // ------------------------------------------------------
      // Kiểm tra đã dùng
      // ------------------------------------------------------
      if (userVoucher.isUsed) {

        return reply.code(400).send({
          success: false,
          error:
            'Voucher này đã được sử dụng.'
        });
      }


      const voucher =
        userVoucher.voucherId;


      if (!voucher) {

        return reply.code(404).send({
          success: false,
          error:
            'Không tìm thấy thông tin voucher.'
        });
      }


      // ------------------------------------------------------
      // Kiểm tra thời gian + status + quantity
      // ------------------------------------------------------
      const validation =
        validateVoucher(voucher);


      if (!validation.valid) {

        return reply.code(400).send({
          success: false,
          error: validation.error
        });
      }


      // ------------------------------------------------------
      // Kiểm tra voucher có thuộc đúng sân không
      // ------------------------------------------------------
      if (
        String(voucher.yardId) !==
        String(yardId)
      ) {

        return reply.code(400).send({
          success: false,
          error:
            'Voucher này không áp dụng cho sân bạn đang đặt.'
        });
      }


      // ------------------------------------------------------
      // discountValue là số tiền giảm cố định
      //
      // Ví dụ:
      //
      // orderAmount = 500000
      // discountValue = 100000
      //
      // discount = 100000
      // finalAmount = 400000
      // ------------------------------------------------------
      const discount =
        Math.min(
          Number(voucher.discountValue || 0),
          orderAmount
        );


      const finalAmount =
        orderAmount - discount;


      // ------------------------------------------------------
      // KHÔNG cập nhật:
      //
      // userVoucher.isUsed = true
      //
      // KHÔNG:
      //
      // voucher.usedCount += 1
      //
      // Chỉ cập nhật khi booking chuyển PAID.
      // ------------------------------------------------------

      return reply.send({

        success: true,

        message:
          'Voucher hợp lệ và có thể sử dụng.',

        userVoucherId:
          userVoucher._id,

        voucherId:
          voucher._id,

        code:
          voucher.code,

        yardId:
          voucher.yardId,

        orderAmount,

        discountAmount:
          discount,

        finalAmount
      });

    } catch (error) {

      console.error(
        '[VOUCHER CONTROLLER] applyVoucher:',
        error
      );

      return reply.code(500).send({
        success: false,
        error:
          'Lỗi server khi áp dụng voucher: ' +
          error.message
      });
    }
  }
};


// ============================================================
// Export
// ============================================================
module.exports = voucherController;
