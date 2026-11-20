const Booking = require('../models/booking.model');
const Yard = require('../models/yard.model');
const BookingSlotLock = require('../models/booking-slot-lock.model');
const User = require('../models/user.model');

function normalizeId(value) {
    if (
        value === null ||
        value === undefined
    ) {
        return '';
    }

    return String(value).trim();
}

function normalizeBookingStatus(status) {
    const value = String(status || '')
        .trim()
        .toLowerCase();

    const mapping = {
        pending: 'pending_payment',

        'chờ xác nhận': 'pending_payment',
        'cho xac nhan': 'pending_payment',

        'đã thanh toán': 'paid',
        'da thanh toan': 'paid',

        'đã hủy sân': 'cancelled',
        'đã hủy': 'cancelled',
        'da huy san': 'cancelled',
        'da huy': 'cancelled',

        holding: 'holding',
        pending_payment: 'pending_payment',
        paid: 'paid',
        cancelled: 'cancelled'

    };

    return mapping[value] || value;
}

function createFallbackYard(booking) {
    const yardId = normalizeId(
        booking.yard
    );

    return {
        _id: yardId,

        name:
            booking.yardName ||
            'Sân thể thao',

        image:
            booking.yardImage ||
            '',

        location:
            booking.areaName ||
            '',

        areaName:
            booking.areaName ||
            ''

    };
}

/**

* Lấy customer ID từ request.user.
*
* Hỗ trợ các trường mà middleware JWT của project
* có thể đang sử dụng:
*
* id
* _id
* userId
* sub
  */
function getCustomerId(request) {
    const user =
        request.user || {};

    return (
        user.id ||
        user._id ||
        user.userId ||
        user.sub ||
        null
    );
}

async function renderCustomerProfile(request, reply) {
    if (request.user?.role !== 'customer') {
        return reply.code(403).send({ success: false, error: 'Chỉ khách hàng mới được truy cập hồ sơ này.' });
    }

    return reply.view('customer-profile.pug', {
        title: 'Hồ sơ cá nhân - SportHub',
        activePage: 'profile',
        user: request.user
    });
}

async function getCustomerProfile(request, reply) {
    if (request.user?.role !== 'customer') {
        return reply.code(403).send({ success: false, error: 'Không có quyền truy cập hồ sơ khách hàng.' });
    }

    const user = await User.findById(getCustomerId(request))
        .select('_id name email phone role createdAt')
        .lean();

    if (!user) {
        return reply.code(404).send({ success: false, error: 'Không tìm thấy hồ sơ.' });
    }

    return reply.send({ success: true, user });
}

async function updateCustomerProfile(request, reply) {
    try {
        if (request.user?.role !== 'customer') {
            return reply.code(403).send({ success: false, error: 'Không có quyền cập nhật hồ sơ khách hàng.' });
        }

        const name = String(request.body?.name || '').trim();
        const email = String(request.body?.email || '').trim().toLowerCase();
        const phone = String(request.body?.phone || '').trim();

        if (name.length < 2 || name.length > 100) {
            return reply.code(400).send({ success: false, error: 'Họ tên cần có từ 2 đến 100 ký tự.' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return reply.code(400).send({ success: false, error: 'Email không hợp lệ.' });
        }
        if (!/^[0-9+().\s-]{8,20}$/.test(phone)) {
            return reply.code(400).send({ success: false, error: 'Số điện thoại cần có từ 8 đến 20 ký tự số.' });
        }

        const customerId = getCustomerId(request);
        const duplicateEmail = await User.findOne({ email, _id: { $ne: customerId } }).select('_id').lean();
        if (duplicateEmail) {
            return reply.code(409).send({ success: false, error: 'Email này đã được sử dụng bởi tài khoản khác.' });
        }

        const user = await User.findByIdAndUpdate(
            customerId,
            { $set: { name, email, phone, updatedAt: new Date() } },
            { new: true, runValidators: true }
        ).select('_id name email phone role createdAt').lean();

        if (!user) {
            return reply.code(404).send({ success: false, error: 'Không tìm thấy hồ sơ.' });
        }

        return reply.send({ success: true, message: 'Đã cập nhật hồ sơ cá nhân.', user });
    } catch (error) {
        request.log.error({ err: error }, 'UPDATE CUSTOMER PROFILE ERROR');
        return reply.code(500).send({ success: false, error: 'Không thể cập nhật hồ sơ lúc này.' });
    }
}

/* =========================================================

* GET CUSTOMER BOOKINGS
* ========================================================= */

/**

* Lấy danh sách booking của customer hiện tại.
*
* Route:
*
* GET /api/customer/bookings
*
* Controller này không nhận customerId từ query/body.
* Customer được xác định từ JWT.
  */
async function getCustomerBookings(
    request,
    reply
) {
    try {
        const customerId =
            getCustomerId(request);

        if (!customerId) {
            return reply
                .code(401)
                .send({
                    success: false,
                    error:
                        'Không xác định được khách hàng.'
                });
        }

        const normalizedCustomerId =
            normalizeId(customerId);

        /* -----------------------------------------------------
      
        * Lấy booking của customer
        * ----------------------------------------------------- */

        const bookings =
            await Booking.find({
                customer:
                    normalizedCustomerId
            })
                .sort({
                    createdAt: -1
                })
                .lean();

        /* -----------------------------------------------------
      
        * Không có booking
        * ----------------------------------------------------- */

        if (
            !bookings ||
            bookings.length === 0
        ) {
            return reply.send({
                success: true,
                bookings: []
            });
        }

        /* -----------------------------------------------------
      
        * Lấy danh sách Yard ID
        *
        * Ví dụ:
        *
        * SAN006
        * SAN007
        * SAN008
        * ----------------------------------------------------- */

        const yardIds = [
            ...new Set(
                bookings
                    .map((booking) =>
                        normalizeId(
                            booking.yard
                        )
                    )
                    .filter(Boolean)
            )
        ];

        let yards = [];

        /* -----------------------------------------------------
      
        * Lấy thông tin Yard
        *
        * Không dùng populate vì booking.yard của project
        * đang lưu mã sân dạng SAN006.
        * ----------------------------------------------------- */

        if (yardIds.length > 0) {
            try {
                yards =
                    await Yard.find({
                        _id: {
                            $in: yardIds
                        }
                    }).lean();
            } catch (yardError) {
                /*
                * Không để lỗi Yard làm hỏng toàn bộ
                * API danh sách booking.
                *
                * Frontend vẫn có thể sử dụng snapshot
                * trong Booking.
                */

                console.warn(
                    '[CUSTOMER CONTROLLER] Không thể lấy Yard:',
                    yardError.message
                );

                yards = [];

            }
        }

        /* -----------------------------------------------------
      
        * Tạo Map:
        *
        * SAN006 -> Yard
        * SAN007 -> Yard
        * ----------------------------------------------------- */

        const yardMap =
            new Map();

        for (
            const yard of yards
        ) {
            if (
                !yard ||
                yard._id === undefined
            ) {
                continue;
            }

            yardMap.set(
                normalizeId(
                    yard._id
                ),
                yard
            );
        }

        /* -----------------------------------------------------
      
        * Chuẩn hóa dữ liệu booking
        * ----------------------------------------------------- */

        const result =
            bookings.map(
                (booking) => {
                    const yardId =
                        normalizeId(
                            booking.yard
                        );

                    const yard =
                        yardMap.get(
                            yardId
                        ) ||
                        createFallbackYard(
                            booking
                        );

                    const status =
                        normalizeBookingStatus(
                            booking.status
                        );

                    /*
                     * Rất quan trọng:
                     *
                     * _id:
                     * BK001
                     *
                     * bookingCode:
                     * BKC00001
                     *
                     * Hai giá trị này không được hoán đổi.
                     */

                    const bookingCode =
                        booking.bookingCode
                            ? normalizeId(
                                booking.bookingCode
                            )
                            : '';

                    /* -----------------------------------------------
                     * Snapshot category
                     * ----------------------------------------------- */

                    const categoryId =
                        booking.categoryId ||
                        null;

                    const categoryName =
                        booking.categoryName ||
                        yard.categoryName ||
                        '';

                    /* -----------------------------------------------
                     * Snapshot type yard
                     * ----------------------------------------------- */

                    const typeYardId =
                        booking.typeYardId ||
                        null;

                    const typeYardName =
                        booking.typeYardName ||
                        yard.typeYardName ||
                        '';

                    /* -----------------------------------------------
                     * Snapshot sub field
                     * ----------------------------------------------- */

                    const subFieldId =
                        booking.subFieldId ||
                        null;

                    const subFieldName =
                        booking.subFieldName ||
                        '';

                    /* -----------------------------------------------
                     * Snapshot area
                     * ----------------------------------------------- */

                    let areaName =
                        booking.areaName ||
                        '';

                    if (
                        !areaName &&
                        booking.area &&
                        typeof booking.area ===
                        'object'
                    ) {
                        areaName =
                            booking.area.name ||
                            '';
                    }

                    if (
                        !areaName &&
                        yard.areaName
                    ) {
                        areaName =
                            yard.areaName;
                    }

                    /* -----------------------------------------------
                     * Payment
                     * ----------------------------------------------- */

                    const payment =
                        booking.payment &&
                            typeof booking.payment ===
                            'object'
                            ? booking.payment
                            : {
                                status,
                                method: '',
                                transactionId: '',
                                paidAt: null,
                                billImage: ''
                            };

                    /* -----------------------------------------------
                     * Return object
                     * ----------------------------------------------- */

                    return {
                        ...booking,

                        /*
                         * Booking._id
                         *
                         * Ví dụ:
                         * BK001
                         */
                        _id: normalizeId(
                            booking._id
                        ),

                        /*
                         * Payment/frontend code
                         *
                         * Ví dụ:
                         * BKC00001
                         */
                        bookingCode,

                        /*
                         * Customer
                         */
                        customer:
                            normalizeId(
                                booking.customer
                            ),

                        /*
                         * Yard
                         */
                        yard: {
                            ...yard,

                            _id:
                                normalizeId(
                                    yard._id ||
                                    yardId
                                )
                        },

                        /*
                         * Status chuẩn
                         */
                        status,

                        /*
                         * Category snapshot
                         */
                        categoryId,

                        categoryName,

                        /*
                         * Type yard snapshot
                         */
                        typeYardId,

                        typeYardName,

                        /*
                         * SubField snapshot
                         */
                        subFieldId,

                        subFieldName,

                        /*
                         * Area snapshot
                         */
                        areaId:
                            booking.areaId ||
                            null,

                        areaName,

                        /*
                         * Payment
                         */
                        payment
                    };
                }

            );

        return reply.send({
            success: true,
            bookings: result
        });
    } catch (error) {
        console.error(
            '[CUSTOMER CONTROLLER] getCustomerBookings:',
            error
        );

        return reply
            .code(500)
            .send({
                success: false,
                error:
                    'Lỗi server khi lấy lịch sử đặt sân.'
            });
    }
}

/* =========================================================

* CANCEL CUSTOMER BOOKING
* ========================================================= */

/**

* Hủy booking của customer.
*
* Route:
*
* PATCH /api/customer/bookings/:id/cancel
*
* :id là Booking._id
*
* Ví dụ:
*
* /api/customer/bookings/BK001/cancel
*
* Không dùng bookingCode ở đây.
  */
async function cancelCustomerBooking(
    request,
    reply
) {
    try {
        const bookingId =
            normalizeId(
                request.params?.id
            );

        const customerId =
            getCustomerId(request);

        /* -----------------------------------------------------
      
        * Kiểm tra customer
        * ----------------------------------------------------- */

        if (!customerId) {
            return reply
                .code(401)
                .send({
                    success: false,
                    error:
                        'Không xác định được khách hàng.'
                });
        }

        /* -----------------------------------------------------
      
        * Kiểm tra booking ID
        * ----------------------------------------------------- */

        if (!bookingId) {
            return reply
                .code(400)
                .send({
                    success: false,
                    error:
                        'Mã booking không hợp lệ.'
                });
        }

        /* -----------------------------------------------------
      
        * Tìm booking thuộc đúng customer
        *
        * Điều này rất quan trọng để customer A không thể
        * hủy booking của customer B.
        * ----------------------------------------------------- */

        const booking =
            await Booking.findOne({
                _id: bookingId,

                customer:
                    normalizeId(
                        customerId
                    )

            });

        if (!booking) {
            return reply
                .code(404)
                .send({
                    success: false,
                    error:
                        'Không tìm thấy booking của bạn.'
                });
        }

        /* -----------------------------------------------------
      
        * Chuẩn hóa status hiện tại
        * ----------------------------------------------------- */

        const currentStatus =
            normalizeBookingStatus(
                booking.status
            );

        /* -----------------------------------------------------
      
        * Chỉ cho phép customer hủy booking đang holding.
        *
        * holding:
        * * đang giữ sân
        * * chưa hoàn tất thanh toán
        *
        * Không cho endpoint này hủy booking paid.
        * ----------------------------------------------------- */

        if (
            currentStatus !==
            'holding'
        ) {
            return reply
                .code(400)
                .send({
                    success: false,
                    error:
                        'Chỉ có thể hủy booking đang trong trạng thái giữ sân.'
                });
        }

        /* -----------------------------------------------------
      
        * Cập nhật trạng thái
        * ----------------------------------------------------- */

        booking.status =
            'cancelled';

        booking.cancelledBy =
            'customer';

        booking.cancelReason =
            'Khách hàng hủy giữ sân.';

        booking.cancelledAt =
            new Date();

        await booking.save();

        /* -----------------------------------------------------
      
        * Xóa BookingSlotLock
        *
        * Booking:
        *
        * BK001
        *
        * BookingSlotLock:
        *
        * bookingId = BK001
        *
        * Sau khi xóa lock, slot có thể được đặt lại.
        * ----------------------------------------------------- */

        try {
            await BookingSlotLock.deleteMany({
                bookingId:
                    booking._id
            });
        } catch (lockError) {
            /*
            * Booking đã chuyển sang cancelled.
            *
            * Nếu xóa lock lỗi thì ghi log.
            * Không đổi booking về trạng thái cũ.
            */

            console.error(
                '[CUSTOMER CONTROLLER] Lỗi xóa BookingSlotLock:',
                lockError
            );
        }

        return reply.send({
            success: true,

            message:
                'Đã hủy lịch đặt sân thành công.',

            booking: {
                _id:
                    normalizeId(
                        booking._id
                    ),

                bookingCode:
                    normalizeId(
                        booking.bookingCode
                    ),

                status:
                    'cancelled',

                cancelledBy:
                    booking.cancelledBy,

                cancelReason:
                    booking.cancelReason,

                cancelledAt:
                    booking.cancelledAt

            }
        });
    } catch (error) {
        console.error(
            '[CUSTOMER CONTROLLER] cancelCustomerBooking:',
            error
        );

        return reply
            .code(500)
            .send({
                success: false,
                error:
                    'Lỗi server khi hủy booking.'
            });
    }
}

/* =========================================================

* EXPORT
* ========================================================= */

module.exports = {
    renderCustomerProfile,
    getCustomerProfile,
    updateCustomerProfile,
    getCustomerBookings,
    cancelCustomerBooking
};