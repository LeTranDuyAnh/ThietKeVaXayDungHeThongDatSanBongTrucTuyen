const Voucher = require('../models/voucher.model');
const Yard = require('../models/yard.model');

function generateVoucherId() {
  return `VC${Date.now()}${Math.floor(Math.random() * 1000)}`;
}


// ======================================================
// LẤY OWNER ID
// ======================================================

function getOwnerId(request) {
  return (
    request.user?._id ||
    request.user?.id ||
    null
  );
}


// ======================================================
// LẤY DANH SÁCH SÂN THUỘC OWNER
// ======================================================

async function getOwnerYards(ownerId) {

  const yards = await Yard.find({
    ownerId: String(ownerId)
  })
    .sort({
      _id: 1
    })
    .lean();

  return yards;
}


// ======================================================
// KIỂM TRA SÂN CÓ THUỘC OWNER KHÔNG
// ======================================================

async function findOwnerYard(ownerId, yardId) {

  if (!yardId) {
    return null;
  }

  return await Yard.findOne({
    _id: String(yardId).trim(),
    ownerId: String(ownerId)
  }).lean();
}


// ======================================================
// LẤY TÊN HIỂN THỊ SÂN
// ======================================================

function getYardDisplayName(yard) {

  if (!yard) {
    return '';
  }

  return (
    yard.name ||
    yard.yardName ||
    yard.yardCode ||
    yard._id ||
    ''
  );
}


// ======================================================
// STATUS THỰC TẾ
// ======================================================

function getActualStatus(voucher) {

  // Owner đã vô hiệu hóa
  if (voucher.status === 'disabled') {
    return 'disabled';
  }

  const now = new Date();

  const startDate = voucher.startDate
    ? new Date(voucher.startDate)
    : null;

  const endDate = voucher.endDate
    ? new Date(voucher.endDate)
    : null;


  // ====================================================
  // HẾT HẠN
  // ====================================================

  if (
    endDate &&
    !Number.isNaN(endDate.getTime()) &&
    now > endDate
  ) {
    return 'expired';
  }


  // ====================================================
  // CHƯA ĐẾN NGÀY BẮT ĐẦU
  // ====================================================

  if (
    startDate &&
    !Number.isNaN(startDate.getTime()) &&
    now < startDate
  ) {
    return 'upcoming';
  }


  // ====================================================
  // HẾT SỐ LƯỢNG
  // ====================================================

  if (
    Number(voucher.quantity) > 0 &&
    Number(voucher.usedCount || 0) >=
      Number(voucher.quantity)
  ) {
    return 'out_of_stock';
  }


  // ====================================================
  // ACTIVE
  // ====================================================

  return 'active';
}


// ======================================================
// VALIDATE DATE
// ======================================================

function parseVoucherDates(startDate, endDate) {

  if (!startDate) {
    return {
      valid: false,
      message: 'Vui lòng chọn ngày bắt đầu'
    };
  }

  if (!endDate) {
    return {
      valid: false,
      message: 'Vui lòng chọn ngày kết thúc'
    };
  }


  const parsedStartDate = new Date(startDate);
  const parsedEndDate = new Date(endDate);


  if (
    Number.isNaN(
      parsedStartDate.getTime()
    )
  ) {
    return {
      valid: false,
      message: 'Ngày bắt đầu không hợp lệ'
    };
  }


  if (
    Number.isNaN(
      parsedEndDate.getTime()
    )
  ) {
    return {
      valid: false,
      message: 'Ngày kết thúc không hợp lệ'
    };
  }


  if (parsedStartDate >= parsedEndDate) {
    return {
      valid: false,
      message: 'Ngày bắt đầu phải trước ngày kết thúc'
    };
  }


  return {
    valid: true,
    startDate: parsedStartDate,
    endDate: parsedEndDate
  };
}


// ======================================================
// LẤY DANH SÁCH VOUCHER OWNER - TRANG PUG
// ======================================================

async function getOwnerVouchers(request, reply) {

  try {

    const ownerId = getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản owner'
      });

    }


    const vouchers = await Voucher.find({
      ownerId: String(ownerId)
    })
      .sort({
        createdAt: -1
      })
      .lean();


    const result = vouchers.map(voucher => ({
      ...voucher,
      status: getActualStatus(voucher)
    }));


    // Lấy các sân thuộc owner
    const yards = await getOwnerYards(ownerId);


    const yardOptions = yards.map(yard => ({
      _id: String(yard._id),
      name: getYardDisplayName(yard)
    }));


    return reply.view(
      'owner-vouchers.pug',
      {
        title: 'Quản lý voucher - SportHub',

        activePage: 'khuyen-mai',

        vouchers: result,

        yards: yardOptions,

        user: request.user
      }
    );

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải trang quản lý voucher'
    });

  }
}


// ======================================================
// API LẤY DANH SÁCH VOUCHER OWNER
// ======================================================

async function getOwnerVouchersApi(request, reply) {

  try {

    const ownerId = getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản owner'
      });

    }


    const vouchers = await Voucher.find({
      ownerId: String(ownerId)
    })
      .sort({
        createdAt: -1
      })
      .lean();

    const ownerYards = await getOwnerYards(ownerId);

    const yardNameById = new Map(
      ownerYards.map(yard => [
        String(yard._id),
        getYardDisplayName(yard)
      ])
    );

    const result = vouchers.map(voucher => ({
      ...voucher,
      yardName:
        yardNameById.get(String(voucher.yardId)) ||
        (voucher.yard && typeof voucher.yard === 'object'
          ? getYardDisplayName(voucher.yard)
          : '') ||
        String(voucher.yardId || ''),
      status: getActualStatus(voucher)
    }));


    return reply.send({
      success: true,
      data: result
    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải danh sách voucher'
    });

  }
}


// ======================================================
// HIỂN THỊ TRANG TẠO VOUCHER
// ======================================================

async function showCreateVoucher(request, reply) {

  try {

    const ownerId = getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản owner'
      });

    }


    const yards = await getOwnerYards(ownerId);


    const yardOptions = yards.map(yard => ({
      _id: String(yard._id),
      name: getYardDisplayName(yard)
    }));


    return reply.view(
      'owner-voucher-create.pug',
      {
        title: 'Thêm voucher - SportHub',

        activePage: 'khuyen-mai',

        yards: yardOptions,

        user: request.user
      }
    );

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({
      success: false,
      message: 'Không thể mở trang tạo voucher'
    });

  }
}


// ======================================================
// TẠO VOUCHER
// ======================================================

async function createVoucher(request, reply) {

  try {

    const ownerId = getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản owner'
      });

    }


    const {
      code,
      yardId,
      discountValue,
      quantity,
      startDate,
      endDate
    } = request.body || {};


    // ==================================================
    // VALIDATE YARD
    // ==================================================

    if (!yardId) {

      return reply.code(400).send({
        success: false,
        message: 'Vui lòng chọn sân áp dụng voucher'
      });

    }


    const ownerYard = await findOwnerYard(
      ownerId,
      yardId
    );


    if (!ownerYard) {

      return reply.code(403).send({
        success: false,
        message: 'Sân được chọn không thuộc quyền quản lý của bạn'
      });

    }


    // ==================================================
    // VALIDATE CODE
    // ==================================================

    if (!code) {

      return reply.code(400).send({
        success: false,
        message: 'Vui lòng nhập mã voucher'
      });

    }


    const normalizedCode = String(code)
      .trim()
      .toUpperCase();


    if (!normalizedCode) {

      return reply.code(400).send({
        success: false,
        message: 'Mã voucher không được để trống'
      });

    }


    // ==================================================
    // VALIDATE DISCOUNT
    // ==================================================

    if (
      discountValue === undefined ||
      discountValue === null ||
      discountValue === ''
    ) {

      return reply.code(400).send({
        success: false,
        message: 'Vui lòng nhập giá trị giảm'
      });

    }


    const parsedDiscount = Number(
      discountValue
    );


    if (
      !Number.isFinite(parsedDiscount) ||
      parsedDiscount <= 0
    ) {

      return reply.code(400).send({
        success: false,
        message: 'Giá trị giảm phải lớn hơn 0'
      });

    }


    // ==================================================
    // VALIDATE QUANTITY
    // ==================================================

    if (
      quantity === undefined ||
      quantity === null ||
      quantity === ''
    ) {

      return reply.code(400).send({
        success: false,
        message: 'Vui lòng nhập số lượng voucher'
      });

    }


    const parsedQuantity = Number(
      quantity
    );


    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity <= 0
    ) {

      return reply.code(400).send({
        success: false,
        message:
          'Số lượng phải là số nguyên lớn hơn 0'
      });

    }


    // ==================================================
    // VALIDATE DATE
    // ==================================================

    const dateResult = parseVoucherDates(
      startDate,
      endDate
    );


    if (!dateResult.valid) {

      return reply.code(400).send({
        success: false,
        message: dateResult.message
      });

    }


    // ==================================================
    // KIỂM TRA CODE TRÙNG
    // ==================================================

    const existed = await Voucher.findOne({
      code: normalizedCode,
      status: { $ne: 'disabled' },
      startDate: { $lte: dateResult.endDate },
      endDate: { $gte: dateResult.startDate }
    });


    if (existed) {

      return reply.code(409).send({
        success: false,
        message: 'Mã voucher đã được dùng trong khoảng thời gian này'
      });

    }


    // ==================================================
    // TẠO VOUCHER
    // ==================================================

    const voucher = await Voucher.create({

      _id: generateVoucherId(),

      code: normalizedCode,

      ownerId: String(ownerId),

      yardId: String(ownerYard._id),

      discountValue: parsedDiscount,

      quantity: parsedQuantity,

      usedCount: 0,

      startDate: dateResult.startDate,

      endDate: dateResult.endDate,

      status: 'active'

    });


    // ==================================================
    // RESPONSE
    // ==================================================

    const result = voucher.toObject();

    result.status = getActualStatus(
      result
    );


    return reply.code(201).send({

      success: true,

      message: 'Tạo voucher thành công',

      data: result

    });

  } catch (error) {

    request.log.error(error);


    if (error.code === 11000) {

      return reply.code(409).send({
        success: false,
        message: 'Mã voucher đã được dùng trong khoảng thời gian này'
      });

    }


    return reply.code(500).send({
      success: false,
      message: 'Không thể tạo voucher'
    });

  }
}


// ======================================================
// HIỂN THỊ TRANG CHỈNH SỬA VOUCHER
// ======================================================

async function showEditVoucher(request, reply) {

  try {

    const ownerId = getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        message: 'Không xác định được tài khoản owner'
      });

    }


    const voucherId = request.params.id;


    const voucher = await Voucher.findOne({

      _id: voucherId,

      ownerId: String(ownerId)

    }).lean();


    if (!voucher) {

      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy voucher'
      });

    }


    voucher.status =
      getActualStatus(voucher);


    const yards = await getOwnerYards(ownerId);


    const yardOptions = yards.map(yard => ({
      _id: String(yard._id),
      name: getYardDisplayName(yard)
    }));


    return reply.view(
      'owner-voucher-edit.pug',
      {

        title:
          'Chỉnh sửa voucher - SportHub',

        activePage: 'khuyen-mai',

        voucher,

        yards: yardOptions,

        user: request.user

      }
    );

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({
      success: false,
      message:
        'Không thể mở trang chỉnh sửa voucher'
    });

  }
}


// ======================================================
// CẬP NHẬT VOUCHER
// ======================================================

async function updateVoucher(request, reply) {

  try {

    const ownerId =
      getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        message:
          'Không xác định được tài khoản owner'
      });

    }


    const voucherId =
      request.params.id;


    const {
      code,
      yardId,
      discountValue,
      quantity,
      startDate,
      endDate,
      status
    } = request.body || {};


    // ==================================================
    // TÌM VOUCHER
    // ==================================================

    const voucher =
      await Voucher.findOne({

        _id: voucherId,

        ownerId: String(ownerId)

      });


    if (!voucher) {

      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy voucher'
      });

    }


    // ==================================================
    // YARD
    // ==================================================

    if (yardId !== undefined) {

      const ownerYard =
        await findOwnerYard(
          ownerId,
          yardId
        );


      if (!ownerYard) {

        return reply.code(403).send({
          success: false,
          message:
            'Sân được chọn không thuộc quyền quản lý của bạn'
        });

      }


      voucher.yardId =
        String(ownerYard._id);

    }


    // ==================================================
    // CODE
    // ==================================================

    if (code !== undefined) {

      const normalizedCode =
        String(code)
          .trim()
          .toUpperCase();


      if (!normalizedCode) {

        return reply.code(400).send({
          success: false,
          message:
            'Mã voucher không được để trống'
        });

      }


      voucher.code =
        normalizedCode;

    }


    // ==================================================
    // DISCOUNT
    // ==================================================

    if (
      discountValue !== undefined
    ) {

      const newDiscount =
        Number(discountValue);


      if (
        !Number.isFinite(newDiscount) ||
        newDiscount <= 0
      ) {

        return reply.code(400).send({
          success: false,
          message:
            'Giá trị giảm phải lớn hơn 0'
        });

      }


      voucher.discountValue =
        newDiscount;

    }


    // ==================================================
    // QUANTITY
    // ==================================================

    if (
      quantity !== undefined
    ) {

      const newQuantity =
        Number(quantity);


      if (
        !Number.isInteger(newQuantity) ||
        newQuantity <= 0
      ) {

        return reply.code(400).send({
          success: false,
          message:
            'Số lượng phải là số nguyên lớn hơn 0'
        });

      }


      if (
        newQuantity <
        Number(
          voucher.usedCount || 0
        )
      ) {

        return reply.code(400).send({

          success: false,

          message:
            `Số lượng không được nhỏ hơn số đã sử dụng (${voucher.usedCount})`

        });

      }


      voucher.quantity =
        newQuantity;

    }


    // ==================================================
    // START DATE
    // ==================================================

    if (
      startDate !== undefined
    ) {

      const newStartDate =
        new Date(startDate);


      if (
        Number.isNaN(
          newStartDate.getTime()
        )
      ) {

        return reply.code(400).send({
          success: false,
          message:
            'Ngày bắt đầu không hợp lệ'
        });

      }


      voucher.startDate =
        newStartDate;

    }


    // ==================================================
    // END DATE
    // ==================================================

    if (
      endDate !== undefined
    ) {

      const newEndDate =
        new Date(endDate);


      if (
        Number.isNaN(
          newEndDate.getTime()
        )
      ) {

        return reply.code(400).send({
          success: false,
          message:
            'Ngày kết thúc không hợp lệ'
        });

      }


      voucher.endDate =
        newEndDate;

    }


    // ==================================================
    // KIỂM TRA DATE
    // ==================================================

    if (
      voucher.startDate &&
      voucher.endDate
    ) {

      if (
        new Date(
          voucher.startDate
        ) >=
        new Date(
          voucher.endDate
        )
      ) {

        return reply.code(400).send({

          success: false,

          message:
            'Ngày bắt đầu phải trước ngày kết thúc'

        });

      }

    }


    // ==================================================
    // STATUS
    // ==================================================

    if (
      status !== undefined
    ) {

      if (
        [
          'active',
          'expired',
          'disabled'
        ].includes(status) === false
      ) {

        return reply.code(400).send({
          success: false,
          message:
            'Trạng thái voucher không hợp lệ'
        });

      }


      // Không cho active voucher đã hết hạn

      if (
        status === 'active' &&
        voucher.endDate &&
        new Date(
          voucher.endDate
        ) <= new Date()
      ) {

        return reply.code(400).send({

          success: false,

          message:
            'Không thể kích hoạt voucher đã hết hạn'

        });

      }


      voucher.status =
        status;

    }


    // ==================================================
    // SAVE
    // ==================================================

    const overlappingVoucher = await Voucher.findOne({
      code: voucher.code,
      _id: { $ne: voucherId },
      status: { $ne: 'disabled' },
      startDate: { $lte: voucher.endDate },
      endDate: { $gte: voucher.startDate }
    }).lean();

    if (overlappingVoucher) {
      return reply.code(409).send({
        success: false,
        message: 'Mã voucher đã được dùng trong khoảng thời gian này'
      });
    }

    await voucher.save();


    // ==================================================
    // RESPONSE
    // ==================================================

    const result =
      voucher.toObject();


    result.status =
      getActualStatus(result);


    return reply.send({

      success: true,

      message:
        'Cập nhật voucher thành công',

      data: result

    });

  } catch (error) {

    request.log.error(error);


    if (
      error.code === 11000
    ) {

      return reply.code(409).send({
        success: false,
        message:
          'Mã voucher đã tồn tại'
      });

    }


    return reply.code(500).send({
      success: false,
      message:
        'Không thể cập nhật voucher'
    });

  }
}


// ======================================================
// API LẤY CHI TIẾT VOUCHER
// ======================================================

async function getVoucherDetail(request, reply) {

  try {

    const ownerId =
      getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        message:
          'Không xác định được tài khoản owner'
      });

    }


    const voucherId =
      request.params.id;


    const voucher =
      await Voucher.findOne({

        _id: voucherId,

        ownerId: String(ownerId)

      }).lean();


    if (!voucher) {

      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy voucher'
      });

    }


    voucher.status =
      getActualStatus(voucher);


    return reply.send({

      success: true,

      data: voucher

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        'Không thể lấy thông tin voucher'

    });

  }
}


// ======================================================
// THAY ĐỔI TRẠNG THÁI VOUCHER
// ======================================================

async function toggleVoucherStatus(
  request,
  reply
) {

  try {

    const ownerId =
      getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({

        success: false,

        message:
          'Không xác định được tài khoản owner'

      });

    }


    const voucherId =
      request.params.id;


    const {
      status
    } = request.body || {};


    // ==================================================
    // VALIDATE STATUS
    // ==================================================

    if (
      [
        'active',
        'expired',
        'disabled'
      ].includes(status) === false
    ) {

      return reply.code(400).send({

        success: false,

        message:
          'Trạng thái voucher không hợp lệ'

      });

    }


    // ==================================================
    // TÌM VOUCHER
    // ==================================================

    const voucher =
      await Voucher.findOne({

        _id: voucherId,

        ownerId: String(ownerId)

      });


    if (!voucher) {

      return reply.code(404).send({

        success: false,

        message:
          'Không tìm thấy voucher'

      });

    }


    // ==================================================
    // ACTIVE
    // ==================================================

    if (
      status === 'active'
    ) {

      const now =
        new Date();


      if (
        voucher.endDate &&
        new Date(
          voucher.endDate
        ) <= now
      ) {

        return reply.code(400).send({

          success: false,

          message:
            'Không thể kích hoạt voucher đã hết hạn'

        });

      }


      if (
        voucher.quantity &&
        Number(
          voucher.usedCount || 0
        ) >=
        Number(
          voucher.quantity
        )
      ) {

        return reply.code(400).send({

          success: false,

          message:
            'Không thể kích hoạt voucher đã hết số lượng'

        });

      }

    }


    // ==================================================
    // EXPIRED
    // ==================================================

    if (
      status === 'expired'
    ) {

      if (
        voucher.endDate &&
        new Date(
          voucher.endDate
        ) > new Date()
      ) {

        return reply.code(400).send({

          success: false,

          message:
            'Voucher chưa đến ngày hết hạn'

        });

      }

    }


    // ==================================================
    // UPDATE
    // ==================================================

    voucher.status =
      status;


    if (status === 'active') {
      const overlappingVoucher = await Voucher.findOne({
        code: voucher.code,
        _id: { $ne: voucherId },
        status: { $ne: 'disabled' },
        startDate: { $lte: voucher.endDate },
        endDate: { $gte: voucher.startDate }
      }).lean();

      if (overlappingVoucher) {
        return reply.code(409).send({
          success: false,
          message: 'Mã voucher đã được dùng trong khoảng thời gian này'
        });
      }
    }

    await voucher.save();


    // ==================================================
    // RESPONSE
    // ==================================================

    const result =
      voucher.toObject();


    result.status =
      getActualStatus(result);


    let message =
      'Cập nhật trạng thái voucher thành công';


    if (
      status === 'disabled'
    ) {

      message =
        'Đã vô hiệu hóa voucher';

    }


    if (
      status === 'active'
    ) {

      message =
        'Đã kích hoạt voucher';

    }


    if (
      status === 'expired'
    ) {

      message =
        'Đã chuyển voucher sang trạng thái hết hạn';

    }


    return reply.send({

      success: true,

      message,

      data: result

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        'Không thể thay đổi trạng thái voucher'

    });

  }
}


// ======================================================
// XÓA VOUCHER
// ======================================================

async function deleteVoucher(request, reply) {

  try {

    const ownerId =
      getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({

        success: false,

        message:
          'Không xác định được tài khoản owner'

      });

    }


    const voucherId =
      request.params.id;


    const voucher =
      await Voucher.findOne({

        _id: voucherId,

        ownerId: String(ownerId)

      });


    if (!voucher) {

      return reply.code(404).send({

        success: false,

        message:
          'Không tìm thấy voucher'

      });

    }


    // ==================================================
    // KHÔNG CHO XÓA VOUCHER ĐÃ SỬ DỤNG
    // ==================================================

    if (
      Number(
        voucher.usedCount
      ) > 0
    ) {

      return reply.code(400).send({

        success: false,

        message:
          `Không thể xóa voucher đã được sử dụng ${voucher.usedCount} lần`

      });

    }


    // ==================================================
    // XÓA
    // ==================================================

    await Voucher.deleteOne({

      _id: voucherId,

      ownerId: String(ownerId)

    });


    return reply.send({

      success: true,

      message:
        'Xóa voucher thành công'

    });

  } catch (error) {

    request.log.error(error);

    return reply.code(500).send({

      success: false,

      message:
        'Không thể xóa voucher'

    });

  }
}


// ======================================================
// EXPORT
// ======================================================

module.exports = {

  getOwnerVouchers,

  getOwnerVouchersApi,

  showCreateVoucher,

  createVoucher,

  showEditVoucher,

  updateVoucher,

  getVoucherDetail,

  toggleVoucherStatus,

  deleteVoucher

};