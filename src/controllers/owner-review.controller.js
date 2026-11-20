// controllers/owner-review.controller.js

const Review = require('../models/review.model');
const Yard = require('../models/yard.model');
const User = require('../models/user.model');

/**
 * =========================================================
 * HELPER
 * =========================================================
 */

/**
 * Lấy ID người dùng từ JWT
 */
function getUserId(request) {
  return (
    request.user?.ownerId ||
    request.user?.userId ||
    request.user?._id ||
    request.user?.id ||
    request.user?.sub ||
    null
  );
}

/**
 * Chuẩn hóa ID
 */
function normalizeId(value) {
  if (value === undefined || value === null) {
    return '';
  }

  return String(value).trim();
}

/**
 * Lấy tên khách hàng
 */
function getCustomerDisplayName(customer) {
  if (!customer) {
    return 'Khách hàng';
  }

  return (
    customer.name ||
    customer.fullName ||
    customer.username ||
    customer.email ||
    normalizeId(customer._id) ||
    'Khách hàng'
  );
}

/**
 * =========================================================
 * LẤY CÁC SÂN THUỘC OWNER
 * =========================================================
 */
async function getOwnerYards(ownerId) {
  const normalizedOwnerId = normalizeId(ownerId);

  if (!normalizedOwnerId) {
    return [];
  }

  return Yard.find({
    ownerId: normalizedOwnerId
  })
    .select(
      '_id name ownerId location image subImages rating reviewCount status createdAt updatedAt'
    )
    .sort({
      name: 1
    })
    .lean();
}

/**
 * =========================================================
 * KIỂM TRA SÂN CÓ THUỘC OWNER KHÔNG
 * =========================================================
 */
async function isYardOwnedByUser(yardId, ownerId) {
  const normalizedYardId = normalizeId(yardId);
  const normalizedOwnerId = normalizeId(ownerId);

  if (!normalizedYardId || !normalizedOwnerId) {
    return null;
  }

  return Yard.findOne({
    _id: normalizedYardId,
    ownerId: normalizedOwnerId
  })
    .select(
      '_id name ownerId rating reviewCount status'
    )
    .lean();
}

/**
 * =========================================================
 * LẤY THÔNG TIN KHÁCH HÀNG
 * =========================================================
 */
async function getCustomer(customerId) {
  const normalizedCustomerId = normalizeId(customerId);

  if (!normalizedCustomerId) {
    return null;
  }

  return User.findById(normalizedCustomerId)
    .select(
      '_id name fullName username email'
    )
    .lean();
}

/**
 * =========================================================
 * TÍNH LẠI RATING CHO SÂN
 *
 * CHỈ REVIEW visible mới được tính
 * =========================================================
 */
async function recalculateYardRating(yardId) {
  const normalizedYardId = normalizeId(yardId);

  if (!normalizedYardId) {
    return {
      rating: 0,
      reviewCount: 0
    };
  }

  const result = await Review.aggregate([
    {
      $match: {
        yardId: normalizedYardId,
        status: 'visible'
      }
    },

    {
      $group: {
        _id: '$yardId',

        averageRating: {
          $avg: '$rating'
        },

        reviewCount: {
          $sum: 1
        }
      }
    }
  ]);

  let rating = 0;
  let reviewCount = 0;

  if (result.length > 0) {
    rating = Number(
      Number(result[0].averageRating || 0).toFixed(1)
    );

    reviewCount = Number(
      result[0].reviewCount || 0
    );
  }

  await Yard.updateOne(
    {
      _id: normalizedYardId
    },
    {
      $set: {
        rating,
        reviewCount,
        updatedAt: new Date()
      }
    }
  );

  return {
    rating,
    reviewCount
  };
}

/**
 * =========================================================
 * RENDER OWNER REVIEW
 *
 * CHỈ LẤY REVIEW ĐÃ TỒN TẠI TRONG MONGODB
 * =========================================================
 */
async function renderOwnerReviews(request, reply) {
  try {
    const ownerId = normalizeId(
      getUserId(request)
    );

    /**
     * -----------------------------------------------------
     * 1. KIỂM TRA OWNER
     * -----------------------------------------------------
     */
    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message:
          'Không xác định được tài khoản chủ sân.'
      });
    }

    /**
     * -----------------------------------------------------
     * 2. LẤY CÁC SÂN CỦA OWNER
     * -----------------------------------------------------
     */
    const yards = await getOwnerYards(ownerId);

    const yardIds = yards
      .map((yard) => normalizeId(yard._id))
      .filter(Boolean);

    /**
     * -----------------------------------------------------
     * 3. NẾU OWNER CHƯA CÓ SÂN
     *
     * Không có review nào.
     * -----------------------------------------------------
     */
    if (yardIds.length === 0) {
      return reply.view(
        'owner-review.pug',
        {
          title:
            'Quản lý đánh giá - SportHub',

          user: request.user,

          activePage: 'danh-gia',

          ownerId,

          yards: [],

          reviews: [],

          statistics: {
            totalReviews: 0,

            visibleReviews: 0,

            hiddenReviews: 0,

            averageRating: 0,

            ratingCounts: {
              5: 0,
              4: 0,
              3: 0,
              2: 0,
              1: 0
            }
          }
        }
      );
    }

    /**
     * -----------------------------------------------------
     * 4. CHỈ LẤY REVIEW THỰC SỰ CÓ TRONG MONGODB
     *
     * Review phải có yardId thuộc các sân của owner.
     *
     * Không tự tạo review.
     * Không tạo dữ liệu giả.
     * Không lấy booking chưa đánh giá.
     * -----------------------------------------------------
     */
    const reviews = await Review.find({
      yardId: {
        $in: yardIds
      }
    })
      .sort({
        createdAt: -1
      })
      .lean();

    /**
     * -----------------------------------------------------
     * 5. MAP SÂN
     * -----------------------------------------------------
     */
    const yardMap = new Map();

    yards.forEach((yard) => {
      yardMap.set(
        normalizeId(yard._id),
        yard
      );
    });

    /**
     * -----------------------------------------------------
     * 6. LẤY ID KHÁCH HÀNG TỪ REVIEW
     *
     * Chỉ lấy customerId thực sự tồn tại trong review.
     * -----------------------------------------------------
     */
    const customerIds = [
      ...new Set(
        reviews
          .map((review) =>
            normalizeId(
              review.customerId
            )
          )
          .filter(Boolean)
      )
    ];

    /**
     * -----------------------------------------------------
     * 7. LẤY THÔNG TIN KHÁCH HÀNG
     * -----------------------------------------------------
     */
    let customers = [];

    if (customerIds.length > 0) {
      customers = await User.find({
        _id: {
          $in: customerIds
        }
      })
        .select(
          '_id name fullName username email'
        )
        .lean();
    }

    /**
     * -----------------------------------------------------
     * 8. MAP KHÁCH HÀNG
     * -----------------------------------------------------
     */
    const customerMap = new Map();

    customers.forEach((customer) => {
      customerMap.set(
        normalizeId(customer._id),
        customer
      );
    });

    /**
     * -----------------------------------------------------
     * 9. FORMAT REVIEW
     *
     * Đây là dữ liệu thực tế lấy từ MongoDB.
     * -----------------------------------------------------
     */
    const formattedReviews = reviews.map(
      (review) => {
        const yard =
          yardMap.get(
            normalizeId(
              review.yardId
            )
          );

        const customer =
          customerMap.get(
            normalizeId(
              review.customerId
            )
          );

        return {
          _id: review._id,

          bookingId:
            review.bookingId || '',

          bookingCode:
            review.bookingCode || '',

          customerId:
            review.customerId || '',

          customerName:
            getCustomerDisplayName(
              customer
            ),

          customerEmail:
            customer?.email || '',

          yardId:
            review.yardId || '',

          yardName:
            yard?.name ||
            'Không xác định',

          rating: Number(
            review.rating || 0
          ),

          comment:
            review.comment || '',

          status:
            review.status ||
            'visible',

          createdAt:
            review.createdAt ||
            null,

          updatedAt:
            review.updatedAt ||
            null
        };
      }
    );

    /**
     * -----------------------------------------------------
     * 10. THỐNG KÊ
     * -----------------------------------------------------
     */

    const totalReviews =
      formattedReviews.length;

    const visibleReviews =
      formattedReviews.filter(
        (review) =>
          review.status === 'visible'
      );

    const hiddenReviews =
      formattedReviews.filter(
        (review) =>
          review.status === 'hidden'
      );

    /**
     * -----------------------------------------------------
     * 11. ĐIỂM TRUNG BÌNH
     *
     * Chỉ tính review visible.
     * -----------------------------------------------------
     */
    let averageRating = 0;

    if (
      visibleReviews.length > 0
    ) {
      const totalRating =
        visibleReviews.reduce(
          (sum, review) =>
            sum +
            Number(
              review.rating || 0
            ),
          0
        );

      averageRating = Number(
        (
          totalRating /
          visibleReviews.length
        ).toFixed(1)
      );
    }

    /**
     * -----------------------------------------------------
     * 12. SỐ LƯỢNG REVIEW THEO SAO
     *
     * owner-review.pug đang dùng:
     *
     * statistics.ratingCounts[rating]
     *
     * nên phải truyền đúng tên ratingCounts.
     * -----------------------------------------------------
     */
    const ratingCounts = {
      5: 0,
      4: 0,
      3: 0,
      2: 0,
      1: 0
    };

    visibleReviews.forEach(
      (review) => {
        const rating =
          Number(review.rating);

        if (
          rating >= 1 &&
          rating <= 5
        ) {
          ratingCounts[rating]++;
        }
      }
    );

    /**
     * -----------------------------------------------------
     * 13. TRẢ DỮ LIỆU CHO PUG
     * -----------------------------------------------------
     */
    return reply.view(
      'owner-review.pug',
      {
        title:
          'Quản lý đánh giá - SportHub',

        user: request.user,

        activePage:
          'danh-gia',

        ownerId,

        yards,

        /**
         * CHỈ REVIEW ĐÃ CÓ TRONG DATABASE
         */
        reviews:
          formattedReviews,

        statistics: {
          totalReviews,

          visibleReviews:
            visibleReviews.length,

          hiddenReviews:
            hiddenReviews.length,

          averageRating,

          ratingCounts
        }
      }
    );
  } catch (error) {
    request.log.error(
      {
        err: error
      },
      'Lỗi render trang owner-review'
    );

    return reply.code(500).send({
      success: false,

      message:
        'Không thể tải danh sách đánh giá.',

      error:
        process.env.NODE_ENV ===
        'development'
          ? error.message
          : undefined
    });
  }
}

/**
 * =========================================================
 * XEM CHI TIẾT REVIEW
 * =========================================================
 */
async function getReviewDetail(
  request,
  reply
) {
  try {
    const ownerId = normalizeId(
      getUserId(request)
    );

    const reviewId = normalizeId(
      request.params?.reviewId
    );

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message:
          'Không xác định được tài khoản chủ sân.'
      });
    }

    if (!reviewId) {
      return reply.code(400).send({
        success: false,
        message:
          'Thiếu reviewId.'
      });
    }

    /**
     * Lấy review trực tiếp từ MongoDB
     */
    const review =
      await Review.findById(
        reviewId
      ).lean();

    if (!review) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy đánh giá.'
      });
    }

    /**
     * Kiểm tra review thuộc sân
     * của owner hiện tại
     */
    const yard =
      await isYardOwnedByUser(
        review.yardId,
        ownerId
      );

    if (!yard) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền xem đánh giá của sân này.'
      });
    }

    const customer =
      await getCustomer(
        review.customerId
      );

    return reply.send({
      success: true,

      data: {
        _id: review._id,

        bookingId:
          review.bookingId || '',

        bookingCode:
          review.bookingCode || '',

        customerId:
          review.customerId || '',

        customerName:
          getCustomerDisplayName(
            customer
          ),

        customerEmail:
          customer?.email || '',

        yardId:
          review.yardId || '',

        yardName:
          yard.name,

        rating: Number(
          review.rating || 0
        ),

        comment:
          review.comment || '',

        status:
          review.status ||
          'visible',

        createdAt:
          review.createdAt ||
          null,

        updatedAt:
          review.updatedAt ||
          null
      }
    });
  } catch (error) {
    request.log.error(
      {
        err: error
      },
      'Lỗi lấy chi tiết review owner'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể lấy chi tiết đánh giá.'
    });
  }
}

/**
 * =========================================================
 * ẨN / HIỆN REVIEW
 * =========================================================
 */
async function updateReviewStatus(
  request,
  reply
) {
  try {
    const ownerId = normalizeId(
      getUserId(request)
    );

    const reviewId = normalizeId(
      request.params?.reviewId
    );

    const status = normalizeId(
      request.body?.status
    ).toLowerCase();

    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        message:
          'Không xác định được tài khoản chủ sân.'
      });
    }

    if (!reviewId) {
      return reply.code(400).send({
        success: false,
        message:
          'Thiếu reviewId.'
      });
    }

    if (
      ![
        'visible',
        'hidden'
      ].includes(status)
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Trạng thái đánh giá không hợp lệ. Chỉ chấp nhận visible hoặc hidden.'
      });
    }

    /**
     * Lấy review thực tế từ MongoDB
     */
    const review =
      await Review.findById(
        reviewId
      );

    if (!review) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy đánh giá.'
      });
    }

    /**
     * Kiểm tra quyền owner
     */
    const yard =
      await isYardOwnedByUser(
        review.yardId,
        ownerId
      );

    if (!yard) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền thay đổi đánh giá của sân này.'
      });
    }

    /**
     * Cập nhật trạng thái review
     */
    review.status = status;

    await review.save();

    /**
     * Cập nhật rating sân
     */
    const ratingInfo =
      await recalculateYardRating(
        review.yardId
      );

    return reply.send({
      success: true,

      message:
        status === 'hidden'
          ? 'Đã ẩn đánh giá.'
          : 'Đã hiển thị đánh giá.',

      data: {
        reviewId:
          review._id,

        bookingId:
          review.bookingId,

        bookingCode:
          review.bookingCode,

        customerId:
          review.customerId,

        yardId:
          review.yardId,

        status:
          review.status,

        rating: Number(
          review.rating || 0
        ),

        yardRating:
          ratingInfo.rating,

        reviewCount:
          ratingInfo.reviewCount
      }
    });
  } catch (error) {
    request.log.error(
      {
        err: error
      },
      'Lỗi cập nhật trạng thái review owner'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể cập nhật trạng thái đánh giá.'
    });
  }
}

/**
 * =========================================================
 * EXPORT
 * =========================================================
 */
module.exports = {
  renderOwnerReviews,
  getReviewDetail,
  updateReviewStatus,
  recalculateYardRating
};