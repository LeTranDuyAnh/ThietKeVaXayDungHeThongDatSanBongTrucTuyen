
const mongoose = require('mongoose');

function getDB() {
  if (
    !mongoose.connection ||
    mongoose.connection.readyState !== 1
  ) {
    throw new Error('MongoDB chưa được kết nối');
  }

  return mongoose.connection.db;
}

// ============================================================
// HELPERS
// ============================================================

function toIdString(id) {
  if (id === undefined || id === null) {
    return '';
  }

  return String(id);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Chuẩn hóa đường dẫn ảnh nhưng không tự tạo đường dẫn mới.
function normalizeImagePath(value) {
  if (typeof value !== 'string') {
    return '';
  }

  return value.trim();
}

// Chuẩn hóa thông tin chủ sân.
function formatOwner(owner) {
  if (!owner) {
    return null;
  }

  return {
    _id: toIdString(owner._id),
    name: owner.name || '',
    email: owner.email || '',
    phone: owner.phone || '',
    status: owner.status || ''
  };
}

// ============================================================
// TRANG TỔNG SÂN
// ============================================================

async function getAllYards(request, reply) {
  try {
    return reply.view('admin-owners-yards.pug', {
      title: 'Tổng sân',
      user: request.user,
      activePage: 'yards'
    });
  } catch (error) {
    request.log.error(
      { err: error },
      'GET ADMIN YARDS PAGE ERROR'
    );

    return reply.code(500).send({
      success: false,
      message: 'Không thể mở trang tổng sân'
    });
  }
}

// ============================================================
// API TỔNG SÂN
// ============================================================

async function getAllYardsApi(request, reply) {
  try {
    const db = getDB();

    const {
      search = '',
      status = '',
      owner = ''
    } = request.query || {};

    const keyword = String(search).trim();
    const selectedStatus = String(status).trim();
    const selectedOwner = String(owner).trim();

    // --------------------------------------------------------
    // 1. LẤY DANH SÁCH CHỦ SÂN
    // --------------------------------------------------------

    const owners = await db
      .collection('users')
      .find({ role: 'owner' })
      .project({
        password: 0,
        passwordHash: 0,
        refreshToken: 0,
        resetPasswordToken: 0
      })
      .sort({ name: 1 })
      .toArray();

    const ownerMap = new Map();

    for (const ownerItem of owners) {
      ownerMap.set(
        toIdString(ownerItem._id),
        ownerItem
      );
    }

    // --------------------------------------------------------
    // 2. TẠO FILTER TÌM KIẾM
    // --------------------------------------------------------

    const filter = {};

    if (keyword) {
      const regex = new RegExp(
        escapeRegex(keyword),
        'i'
      );

      filter.$or = [
        { _id: regex },
        { name: regex },
        { ownerId: regex },
        { categoryId: regex },
        { areaId: regex },
        { location: regex }
      ];
    }

    // --------------------------------------------------------
    // 3. LỌC TRẠNG THÁI
    // --------------------------------------------------------

    if (selectedStatus) {
      if (!['active', 'inactive'].includes(selectedStatus)) {
        return reply.code(400).send({
          success: false,
          message: 'Trạng thái sân không hợp lệ'
        });
      }

      filter.status = selectedStatus;
    }

    // --------------------------------------------------------
    // 4. LỌC CHỦ SÂN
    // --------------------------------------------------------

    if (selectedOwner) {
      filter.ownerId = selectedOwner;
    }

    // --------------------------------------------------------
    // 5. LẤY DANH SÁCH SÂN
    // --------------------------------------------------------

    const yards = await db
      .collection('yards')
      .find(filter)
      .sort({
        createdAt: -1,
        _id: 1
      })
      .toArray();

    // --------------------------------------------------------
    // 6. GẮN THÔNG TIN CHỦ SÂN VÀ CHUẨN HÓA ẢNH
    // --------------------------------------------------------

    const data = yards.map((yard) => {
      const ownerId = toIdString(yard.ownerId);
      const ownerInfo = ownerMap.get(ownerId) || null;

      return {
        ...yard,

        // Chuẩn hóa mã chủ sân.
        ownerId,

        // Thông tin chủ sân cho frontend.
        ownerInfo: formatOwner(ownerInfo),

        ownerName: ownerInfo
          ? ownerInfo.name || ''
          : 'Không xác định',

        // Ảnh đại diện sân.
        image: normalizeImagePath(yard.image),

        // Danh sách ảnh bổ sung.
        subImages: Array.isArray(yard.subImages)
          ? yard.subImages
              .map(normalizeImagePath)
              .filter(Boolean)
          : []
      };
    });

    // --------------------------------------------------------
    // 7. THỐNG KÊ TOÀN HỆ THỐNG
    // --------------------------------------------------------

    const [total, active, inactive] = await Promise.all([
      db.collection('yards').countDocuments(),

      db.collection('yards').countDocuments({
        status: 'active'
      }),

      db.collection('yards').countDocuments({
        status: 'inactive'
      })
    ]);

    // --------------------------------------------------------
    // 8. DANH SÁCH CHỦ SÂN CHO DROPDOWN
    // --------------------------------------------------------

    const ownerOptions = owners.map((ownerItem) => ({
      _id: toIdString(ownerItem._id),
      name: ownerItem.name || '',
      email: ownerItem.email || '',
      phone: ownerItem.phone || '',
      status: ownerItem.status || ''
    }));

    // --------------------------------------------------------
    // 9. RESPONSE
    // --------------------------------------------------------

    return reply.send({
      success: true,
      data,
      total: data.length,

      stats: {
        total,
        active,
        inactive
      },

      owners: ownerOptions
    });
  } catch (error) {
    request.log.error(
      { err: error },
      'GET ALL YARDS API ERROR'
    );

    return reply.code(500).send({
      success: false,
      message: 'Không thể lấy danh sách tổng sân'
    });
  }
}

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  getAllYards,
  getAllYardsApi
};