const Review = require('../models/review.model');
const Booking = require('../models/booking.model');
const Yard = require('../models/yard.model');

/* ==========================================================
 * HELPER: GET USER ID
 * ========================================================== */

function getUserId(request) {
  return String(
    request.user?.userId ||
    request.user?._id ||
    request.user?.id ||
    request.user?.sub ||
    ''
  ).trim();
}

/* ==========================================================
 * HELPER: GENERATE REVIEW ID
 *
 * REV001
 * REV002
 * REV003
 * ========================================================== */

async function generateReviewId() {
  const latest = await Review.findOne({})
    .sort({ _id: -1 })
    .select('_id')
    .lean();

  if (!latest?._id) {
    return 'REV001';
  }

  const match = String(latest._id).match(/^REV(\d+)$/);

  if (!match) {
    return 'REV001';
  }

  const nextNumber = Number(match[1]) + 1;

  return `REV${String(nextNumber).padStart(3, '0')}`;
}

/* ==========================================================
 * HELPER: PARSE DD/MM/YYYY
 * ========================================================== */

function parseBookingDate(dateString) {
  const value = String(dateString || '').trim();

  const match = value.match(
    /^(\d{2})\/(\d{2})\/(\d{4})$/
  );

  if (!match) {
    return null;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  const date = new Date(
    year,
    month - 1,
    day
  );

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

/* ==========================================================
 * HELPER: TIME TO MINUTES
 *
 * 18:30 -> 1110
 * 24:00 -> 1440
 * ========================================================== */

function timeToMinutes(timeString) {
  const value = String(timeString || '').trim();

  const match = value.match(
    /^(\d{1,2}):(\d{2})$/
  );

  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);

  if (
    hour < 0 ||
    hour > 24 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  if (hour === 24 && minute !== 0) {
    return null;
  }

  return hour * 60 + minute;
}

/* ==========================================================
 * HELPER: GET BOOKING END DATETIME
 *
 * Date:
 * DD/MM/YYYY
 *
 * End time:
 * HH:MM
 * ========================================================== */

function getBookingEndDateTime(booking) {
  const date = parseBookingDate(
    booking?.date
  );

  if (!date) {
    return null;
  }

  const endTime = String(
    booking?.endTime ||
    booking?.timeEnd ||
    booking?.end ||
    ''
  ).trim();

  if (!endTime) {
    return null;
  }

  const minutes = timeToMinutes(endTime);

  if (minutes === null) {
    return null;
  }

  /* 24:00 = 00:00 ngày hôm sau */
  if (minutes === 1440) {
    date.setDate(
      date.getDate() + 1
    );

    date.setHours(
      0,
      0,
      0,
      0
    );

    return date;
  }

  date.setHours(
    Math.floor(minutes / 60),
    minutes % 60,
    0,
    0
  );

  return date;
}

/* ==========================================================
 * HELPER: CHECK BOOKING FINISHED
 * ========================================================== */

function hasBookingFinished(booking) {
  const endDateTime =
    getBookingEndDateTime(booking);

  if (!endDateTime) {
    return false;
  }

  return new Date() >= endDateTime;
}

/* ==========================================================
 * GET MY REVIEWS
 *
 * GET /api/customer/reviews
 * GET /api/customer/reviews/my
 * ========================================================== */

async function getMyReviews(request, reply) {
  try {
    const customerId = getUserId(request);

    console.log(
      '[REVIEW] getMyReviews - customerId:',
      customerId
    );

    if (!customerId) {
      return reply.code(401).send({
        success: false,
        message: 'Chưa xác thực người dùng.'
      });
    }

    const reviews = await Review.find({
      customerId
    })
      .sort({
        createdAt: -1
      })
      .lean();

    console.log(
      '[REVIEW] getMyReviews - số review:',
      reviews.length
    );

    return reply.send({
      success: true,
      reviews
    });
  } catch (error) {
    request.log.error(
      error,
      'Lỗi lấy danh sách review của customer'
    );

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải danh sách đánh giá.'
    });
  }
}

/* ==========================================================
 * GET REVIEW OF ONE BOOKING
 *
 * GET /api/customer/reviews/booking/:bookingId
 * ========================================================== */

async function getBookingReview(
  request,
  reply
) {
  try {
    const customerId = getUserId(request);

    if (!customerId) {
      return reply.code(401).send({
        success: false,
        message: 'Chưa xác thực người dùng.'
      });
    }

    const bookingId = String(
      request.params?.bookingId || ''
    ).trim();

    if (!bookingId) {
      return reply.code(400).send({
        success: false,
        message: 'Thiếu mã booking.'
      });
    }

    console.log(
      '[REVIEW] getBookingReview:',
      {
        bookingId,
        customerId
      }
    );

    /* ======================================================
     * FIND BOOKING
     * ====================================================== */

    const booking = await Booking.findOne({
      _id: bookingId
    }).lean();

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy booking.'
      });
    }

    /* ======================================================
     * CHECK CUSTOMER OWNERSHIP
     * ====================================================== */

    if (
      String(
        booking.customer || ''
      ).trim() !== customerId
    ) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền với booking này.'
      });
    }

    /* ======================================================
     * FIND REVIEW
     * ====================================================== */

    const review = await Review.findOne({
      bookingId,
      customerId
    }).lean();

    /* ======================================================
     * CHECK ELIGIBILITY
     * ====================================================== */

    const bookingStatus =
      String(
        booking.status || ''
      ).toLowerCase();

    const finished =
      hasBookingFinished(booking);

    const eligible =
      bookingStatus === 'paid' &&
      finished &&
      !review;

    let reason = '';

    if (bookingStatus !== 'paid') {
      reason =
        'Booking chưa ở trạng thái đã thanh toán.';
    } else if (!finished) {
      reason =
        'Bạn chỉ có thể đánh giá sau khi đã sử dụng sân.';
    } else if (review) {
      reason =
        'Booking này đã được đánh giá.';
    }

    return reply.send({
      success: true,
      eligible,
      reviewed: Boolean(review),
      reason,
      review: review || null
    });
  } catch (error) {
    request.log.error(
      error,
      'Lỗi kiểm tra review booking'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể kiểm tra đánh giá booking.'
    });
  }
}

/* ==========================================================
 * CREATE REVIEW
 *
 * POST /api/customer/reviews
 *
 * Body:
 *
 * {
 *   bookingId: "BK001",
 *   rating: 5,
 *   comment: "Sân rất tốt..."
 * }
 *
 * Frontend KHÔNG cần gửi:
 * - customerId
 * - bookingCode
 * - yardId
 *
 * Backend tự lấy tất cả từ JWT + Booking.
 * ========================================================== */

async function createReview(
  request,
  reply
) {
  try {
    /* ======================================================
     * GET CUSTOMER ID FROM JWT
     * ====================================================== */

    const customerId = getUserId(request);

    if (!customerId) {
      return reply.code(401).send({
        success: false,
        message: 'Phiên đăng nhập đã hết.'
      });
    }

    const body = request.body || {};

    const bookingId = String(
      body.bookingId || ''
    ).trim();

    const rating = Number(
      body.rating
    );

    const comment = String(
      body.comment || ''
    ).trim();

    /* ======================================================
     * VALIDATE BOOKING ID
     * ====================================================== */

    if (!bookingId) {
      return reply.code(400).send({
        success: false,
        message:
          'Vui lòng chọn booking cần đánh giá.'
      });
    }

    /* ======================================================
     * VALIDATE RATING
     * ====================================================== */

    if (
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Số sao phải từ 1 đến 5.'
      });
    }

    /* ======================================================
     * VALIDATE COMMENT
     * ====================================================== */

    if (comment.length > 1000) {
      return reply.code(400).send({
        success: false,
        message:
          'Nội dung đánh giá không được vượt quá 1000 ký tự.'
      });
    }

    /* ======================================================
     * FIND BOOKING
     * ====================================================== */

    const booking = await Booking.findOne({
      _id: bookingId
    });

    if (!booking) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy booking.'
      });
    }

    /* ======================================================
     * GET BOOKING CODE
     *
     * Booking._id:
     * BK001
     *
     * Booking.bookingCode:
     * BKC00001
     * ====================================================== */

    const bookingCode = String(
      booking.bookingCode || ''
    ).trim().toUpperCase();

    if (!bookingCode) {
      return reply.code(400).send({
        success: false,
        message:
          'Booking chưa có bookingCode.'
      });
    }

    if (!/^BKC\d{5}$/.test(bookingCode)) {
      return reply.code(400).send({
        success: false,
        message:
          'bookingCode của booking không hợp lệ.'
      });
    }

    /* ======================================================
     * CHECK CUSTOMER
     *
     * Booking.customer = KH001
     * JWT customerId   = KH001
     * ====================================================== */

    const bookingCustomerId =
      String(
        booking.customer || ''
      ).trim();

    if (
      !bookingCustomerId ||
      bookingCustomerId !== customerId
    ) {
      return reply.code(403).send({
        success: false,
        message:
          'Bạn không có quyền đánh giá booking này.'
      });
    }

    /* ======================================================
     * ONLY PAID
     * ====================================================== */

    const bookingStatus =
      String(
        booking.status || ''
      ).toLowerCase();

    if (bookingStatus !== 'paid') {
      return reply.code(400).send({
        success: false,
        message:
          'Chỉ booking đã thanh toán mới được đánh giá.'
      });
    }

    /* ======================================================
     * CHECK BOOKING FINISHED
     * ====================================================== */

    if (!hasBookingFinished(booking)) {
      return reply.code(400).send({
        success: false,
        message:
          'Bạn chỉ có thể đánh giá sau khi đã sử dụng sân.'
      });
    }

    /* ======================================================
     * CHECK EXISTING REVIEW
     * ====================================================== */

    const existingReview =
      await Review.findOne({
        bookingId
      }).lean();

    if (existingReview) {
      return reply.code(409).send({
        success: false,
        message:
          'Booking này đã được đánh giá.'
      });
    }

    /* ======================================================
     * GET YARD ID
     * ====================================================== */

    const yardId = String(
      booking.yard || ''
    ).trim();

    if (!yardId) {
      return reply.code(400).send({
        success: false,
        message:
          'Booking chưa xác định được sân.'
      });
    }

    /* ======================================================
     * FIND YARD
     * ====================================================== */

    const yard = await Yard.findOne({
      _id: yardId
    }).lean();

    if (!yard) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy sân của booking.'
      });
    }

    /* ======================================================
     * GENERATE REVIEW ID
     * ====================================================== */

    const reviewId =
      await generateReviewId();

    /* ======================================================
     * CREATE REVIEW
     *
     * Cấu trúc:
     *
     * _id         = REV001
     * bookingId   = BK001
     * bookingCode = BKC00001
     * customerId  = KH001
     * yardId      = SAN006
     * rating      = 5
     * comment     = ...
     * status      = visible
     * ====================================================== */

    const review =
      await Review.create({
        _id: reviewId,

        bookingId,

        bookingCode,

        customerId,

        yardId,

        rating,

        comment,

        status: 'visible'
      });

    /* ======================================================
     * RECALCULATE YARD RATING
     * ====================================================== */

    const yardRating =
      await recalculateYardRating(
        yardId
      );

    console.log(
      '[REVIEW] Tạo review thành công:',
      {
        reviewId,
        bookingId,
        bookingCode,
        customerId,
        yardId,
        rating,
        comment
      }
    );

    /* ======================================================
     * RESPONSE
     * ====================================================== */

    return reply.code(201).send({
      success: true,

      message:
        'Đánh giá sân thành công.',

      review: {
        _id: review._id,

        bookingId:
          review.bookingId,

        bookingCode:
          review.bookingCode,

        customerId:
          review.customerId,

        yardId:
          review.yardId,

        rating:
          review.rating,

        comment:
          review.comment,

        status:
          review.status,

        createdAt:
          review.createdAt
      },

      yardRating
    });
  } catch (error) {
    /* ======================================================
     * DUPLICATE REVIEW
     * ====================================================== */

    if (error?.code === 11000) {
      return reply.code(409).send({
        success: false,
        message:
          'Booking này đã được đánh giá.'
      });
    }

    /* ======================================================
     * MONGOOSE VALIDATION ERROR
     * ====================================================== */

    if (
      error?.name === 'ValidationError'
    ) {
      const message =
        Object.values(
          error.errors || {}
        )
          .map(
            item => item.message
          )
          .join(' ');

      request.log.error(
        error,
        'Review validation error'
      );

      return reply.code(400).send({
        success: false,
        message:
          message ||
          'Dữ liệu đánh giá không hợp lệ.'
      });
    }

    /* ======================================================
     * OTHER ERROR
     * ====================================================== */

    request.log.error(
      error,
      'Lỗi tạo review'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể gửi đánh giá.'
    });
  }
}

/* ==========================================================
 * RECALCULATE YARD RATING
 * ========================================================== */

async function recalculateYardRating(
  yardId
) {
  const ratingStats =
    await Review.aggregate([
      {
        $match: {
          yardId,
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

  if (ratingStats.length > 0) {
    rating =
      Number(
        ratingStats[0].averageRating
      ) || 0;

    reviewCount =
      Number(
        ratingStats[0].reviewCount
      ) || 0;
  }

  rating =
    Number(
      rating.toFixed(1)
    );

  await Yard.updateOne(
    {
      _id: yardId
    },
    {
      $set: {
        rating,
        reviewCount
      }
    }
  );

  return {
    rating,
    reviewCount
  };
}

/* ==========================================================
 * EXPORT
 * ========================================================== */

module.exports = {
  getMyReviews,
  getBookingReview,
  createReview,
  recalculateYardRating
};