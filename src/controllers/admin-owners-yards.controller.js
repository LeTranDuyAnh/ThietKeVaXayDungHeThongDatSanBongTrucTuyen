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

// Chuẩn hóa thông tin khu vực (tách riêng với địa chỉ chi tiết).
function formatArea(area) {
  if (!area || typeof area !== 'object') {
    return null;
  }

  const city = String(area.city || '').trim();
  const ward = String(area.ward || '').trim();
  const group = String(area.group || '').trim();
  const name = String(area.name || '').trim();

  const hierarchy = [city, ward, group].filter(Boolean).join(' → ');
  const displayName = hierarchy || name;

  return {
    _id: toIdString(area._id),
    name: displayName,
    rawName: name,
    city,
    ward,
    group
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
    // 1. LẤY DANH SÁCH CHỦ SÂN & KHU VỰC
    // --------------------------------------------------------

    const [owners, areas] = await Promise.all([
      db
        .collection('users')
        .find({ role: 'owner' })
        .project({
          password: 0,
          passwordHash: 0,
          refreshToken: 0,
          resetPasswordToken: 0
        })
        .sort({ name: 1 })
        .toArray(),

      db
        .collection('areas')
        .find({})
        .toArray()
    ]);

    const ownerMap = new Map();

    for (const ownerItem of owners) {
      ownerMap.set(
        toIdString(ownerItem._id),
        ownerItem
      );
    }

    const areaMap = new Map();
    const matchedAreaIds = [];
    const keywordRegex = keyword
      ? new RegExp(escapeRegex(keyword), 'i')
      : null;

    for (const areaItem of areas) {
      const areaIdStr = toIdString(areaItem._id);
      areaMap.set(areaIdStr, areaItem);

      if (keywordRegex) {
        const areaText = [
          areaItem._id,
          areaItem.name,
          areaItem.city,
          areaItem.ward,
          areaItem.group
        ]
          .filter(Boolean)
          .join(' ');

        if (keywordRegex.test(areaText)) {
          matchedAreaIds.push(areaItem._id);
        }
      }
    }

    // --------------------------------------------------------
    // 2. TẠO FILTER TÌM KIẾM
    // --------------------------------------------------------

    const filter = {};

    if (keywordRegex) {
      const orConditions = [
        { _id: keywordRegex },
        { name: keywordRegex },
        { ownerId: keywordRegex },
        { categoryId: keywordRegex },
        { areaId: keywordRegex },
        { location: keywordRegex },
        { address: keywordRegex },
        { 'area.name': keywordRegex },
        { 'area.city': keywordRegex },
        { 'area.ward': keywordRegex },
        { 'area.group': keywordRegex }
      ];

      if (matchedAreaIds.length > 0) {
        orConditions.push({ areaId: { $in: matchedAreaIds } });
      }

      filter.$or = orConditions;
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
    // 6. GẮN THÔNG TIN CHỦ SÂN, KHU VỰC VÀ GIỮ NGUYÊN ĐỊA CHỈ CHI TIẾT
    // --------------------------------------------------------

    const data = yards.map((yard) => {
      const ownerId = toIdString(yard.ownerId);
      const ownerInfo = ownerMap.get(ownerId) || null;

      const areaId = toIdString(yard.areaId);
      const rawArea =
        areaMap.get(areaId) ||
        (yard.area && typeof yard.area === 'object' ? yard.area : null);

      const areaInfo = formatArea(rawArea);
      const areaName = areaInfo && areaInfo.name
        ? areaInfo.name
        : 'Chưa cập nhật';

      // Giữ nguyên địa chỉ chi tiết gốc từ DB
      const detailAddress = String(yard.location || yard.address || '').trim();

      return {
        ...yard,

        // Chuẩn hóa mã chủ sân & khu vực.
        ownerId,
        areaId: areaId || (areaInfo ? areaInfo._id : ''),

        // Thông tin chủ sân cho frontend.
        ownerInfo: formatOwner(ownerInfo),
        ownerName: ownerInfo
          ? ownerInfo.name || ''
          : 'Không xác định',

        // Thông tin khu vực riêng biệt.
        areaInfo,
        areaName,

        // Giữ nguyên địa chỉ chi tiết gốc.
        location: detailAddress,
        address: String(yard.address || detailAddress).trim(),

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