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

async function getAreas(request, reply) {
  try {
    return reply.view(
      'admin-areas.pug',
      {
        user: request.user,
        activePage: 'areas',
        headerTitle: 'Quản lý khu vực',
        headerSubtitle:
          'Quản lý các khu vực hoạt động của sàn thể thao'
      }
    );
  } catch (error) {
    request.log.error(error);

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể mở trang quản lý khu vực'
      });
  }
}

// API - LẤY DANH SÁCH KHU VỰC
async function getAreasApi(request, reply) {
  try {
    const db = getDB();
    const {
      search = '',
      city = '',
      ward = '',
      group = ''
    } = request.query || {};

    const conditions = [];

    if (typeof city === 'string' && city.trim()) {
      conditions.push({
        city: { $regex: `^${escapeRegex(city.trim())}$`, $options: 'i' }
      });
    }

    if (typeof ward === 'string' && ward.trim()) {
      conditions.push({
        ward: { $regex: `^${escapeRegex(ward.trim())}$`, $options: 'i' }
      });
    }

    if (typeof group === 'string' && group.trim()) {
      conditions.push({
        group: { $regex: `^${escapeRegex(group.trim())}$`, $options: 'i' }
      });
    }

    if (typeof search === 'string' && search.trim()) {
      const keywordRegex = {
        $regex: escapeRegex(search.trim()),
        $options: 'i'
      };

      conditions.push({
        $or: [
          { _id: keywordRegex },
          { city: keywordRegex },
          { ward: keywordRegex },
          { group: keywordRegex },
          { tags: keywordRegex }
        ]
      });
    }

    const filter = conditions.length ? { $and: conditions } : {};

    const areas = await db
      .collection('areas')
      .find(filter)
      .sort({ city: 1, ward: 1, group: 1, _id: 1 })
      .toArray();

    return reply.send({
      success: true,
      areas
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({
      success: false,
      message: 'Không thể lấy danh sách khu vực'
    });
  }
}

// ========================================
// TẠO MÃ KHU VỰC TỰ ĐỘNG
// KV001, KV002, KV003...
// ========================================
async function generateAreaId(db) {
  const areas = await db
    .collection('areas')
    .find({
      _id: {
        $regex: '^KV[0-9]+$'
      }
    })
    .project({
      _id: 1
    })
    .toArray();

  let maxNumber = 0;

  for (const area of areas) {
    const number = parseInt(
      area._id.replace('KV', ''),
      10
    );

    if (
      !Number.isNaN(number) &&
      number > maxNumber
    ) {
      maxNumber = number;
    }
  }

  const nextNumber = maxNumber + 1;

  return `KV${String(nextNumber).padStart(3, '0')}`;
}

// ========================================
// API - THÊM KHU VỰC
// ========================================
async function createArea(request, reply) {
  try {
    const db = getDB();

    const {
      city,
      ward = '',
      group = ''
    } = request.body || {};

    // ========================================
    // KIỂM TRA CITY
    // ========================================
    if (
      typeof city !== 'string' ||
      !city.trim()
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng nhập tên thành phố'
        });
    }

    const cityName = city.trim();
    const wardName = typeof ward === 'string' ? ward.trim() : '';
    const groupName = typeof group === 'string' ? group.trim() : '';

    // ========================================
    // KIỂM TRA TRÙNG KHU VỰC (TP / PHƯỜNG / TỔ)
    // ========================================
    const existingArea = await db
      .collection('areas')
      .findOne({
        city: {
          $regex: `^${escapeRegex(cityName)}$`,
          $options: 'i'
        },
        ward: {
          $regex: `^${escapeRegex(wardName)}$`,
          $options: 'i'
        },
        group: {
          $regex: `^${escapeRegex(groupName)}$`,
          $options: 'i'
        }
      });

    if (existingArea) {
      return reply
        .code(409)
        .send({
          success: false,
          message:
            'Khu vực (Thành phố / Phường / Tổ) này đã tồn tại'
        });
    }

    // ========================================
    // TẠO MÃ TỰ ĐỘNG
    // ========================================
    const areaId =
      await generateAreaId(db);

    // ========================================
    // TẠO KHU VỰC
    // ========================================
    const newArea = {
      _id: areaId,
      city: cityName,
      ward: wardName,
      group: groupName
    };

    await db
      .collection('areas')
      .insertOne(newArea);

    return reply
      .code(201)
      .send({
        success: true,
        message:
          'Thêm khu vực thành công',
        area: newArea
      });

  } catch (error) {
    request.log.error(error);

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể thêm khu vực'
      });
  }
}

// ========================================
// API - SỬA KHU VỰC
// ========================================
async function updateArea(request, reply) {
  try {
    const db = getDB();
    const { id } = request.params;
    const { city, ward = '', group = '' } = request.body || {};

    if (typeof id !== 'string' || !id.trim()) {
      return reply.code(400).send({
        success: false,
        message: 'Thiếu mã khu vực'
      });
    }

    if (typeof city !== 'string' || !city.trim()) {
      return reply.code(400).send({
        success: false,
        message: 'Vui lòng nhập tên thành phố'
      });
    }

    const areaId = id.trim();
    const cityName = city.trim();
    const wardName = typeof ward === 'string' ? ward.trim() : '';
    const groupName = typeof group === 'string' ? group.trim() : '';

    const currentArea = await db.collection('areas').findOne({ _id: areaId });
    if (!currentArea) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy khu vực'
      });
    }

    const existingArea = await db.collection('areas').findOne({
      _id: { $ne: areaId },
      city: { $regex: `^${escapeRegex(cityName)}$`, $options: 'i' },
      ward: { $regex: `^${escapeRegex(wardName)}$`, $options: 'i' },
      group: { $regex: `^${escapeRegex(groupName)}$`, $options: 'i' }
    });

    if (existingArea) {
      return reply.code(409).send({
        success: false,
        message: 'Khu vực (Thành phố / Phường / Tổ) này đã tồn tại'
      });
    }

    await db.collection('areas').updateOne(
      { _id: areaId },
      {
        $set: {
          city: cityName,
          ward: wardName,
          group: groupName
        }
      }
    );

    const updatedArea = await db.collection('areas').findOne({ _id: areaId });

    return reply.send({
      success: true,
      message: 'Cập nhật khu vực thành công',
      area: updatedArea
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({
      success: false,
      message: 'Không thể cập nhật khu vực'
    });
  }
}

// ========================================
// API - XÓA KHU VỰC
// ========================================
async function deleteArea(request, reply) {
  try {
    const db = getDB();

    const {
      id
    } = request.params;

    // ========================================
    // KIỂM TRA ID
    // ========================================
    if (
      typeof id !== 'string' ||
      !id.trim()
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Thiếu mã khu vực'
        });
    }

    const areaId = id.trim();

    // ========================================
    // KIỂM TRA KHU VỰC
    // ========================================
    const area = await db
      .collection('areas')
      .findOne({
        _id: areaId
      });

    if (!area) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy khu vực'
        });
    }

    // ========================================
    // KIỂM TRA ĐANG ĐƯỢC YARD SỬ DỤNG
    // ========================================
    const yardUsingArea = await db
      .collection('yards')
      .findOne({
        area: areaId
      });

    if (yardUsingArea) {
      return reply
        .code(409)
        .send({
          success: false,
          message:
            'Không thể xóa khu vực vì đang có cơ sở sân sử dụng khu vực này'
        });
    }

    // ========================================
    // XÓA
    // ========================================
    const result = await db
      .collection('areas')
      .deleteOne({
        _id: areaId
      });

    if (
      result.deletedCount === 0
    ) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy khu vực'
        });
    }

    return reply.send({
      success: true,
      message:
        'Xóa khu vực thành công'
    });

  } catch (error) {
    request.log.error(error);

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể xóa khu vực'
      });
  }
}

// ========================================
// ESCAPE REGEX
// ========================================
function escapeRegex(value) {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );
}

// ========================================
// EXPORT
// ========================================
module.exports = {
  getAreas,
  getAreasApi,
  createArea,
  updateArea,
  deleteArea
};