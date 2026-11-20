const bcrypt = require('bcrypt');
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

const TYPE_YARD_REGEX = /^TY\d{3,}$/;
const CATEGORY_REGEX = /^CAT\d{3,}$/;

/* =========================================================
   HELPER
========================================================= */

function escapeRegex(value) {
  return String(value).replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );
}

/* =========================================================
   GENERATE TYPE YARD CODE
========================================================= */

async function generateTypeYardCode(db) {
  const docs = await db
    .collection('type_yards')
    .find(
      {
        _id: {
          $regex: '^TY\\d+$'
        }
      },
      {
        projection: {
          _id: 1
        }
      }
    )
    .toArray();

  let maxNumber = 0;

  for (const doc of docs) {
    const match = String(doc._id).match(/^TY(\d+)$/);

    if (match) {
      const number = Number(match[1]);

      if (number > maxNumber) {
        maxNumber = number;
      }
    }
  }

  return `TY${String(maxNumber + 1).padStart(3, '0')}`;
}

/* =========================================================
   GET CATEGORY
========================================================= */

async function getCategory(db, categoryId) {
  if (!CATEGORY_REGEX.test(categoryId)) {
    return null;
  }

  return db
    .collection('categories')
    .findOne({
      _id: categoryId
    });
}

/* =========================================================
   GET PAGE
========================================================= */

async function getTypeYards(request, reply) {
  try {
    const db = getDB();

    const categories = await db
      .collection('categories')
      .find({})
      .sort({
        name: 1
      })
      .toArray();

    console.log(
      'ADMIN TYPE YARDS - categories:',
      categories.length
    );

    return reply.view(
      'admin-type-yards.pug',
      {
        user: request.user || null,
        categories: categories || [],
        currentPage: 'type-yards'
      }
    );
  } catch (error) {
    console.error(
      'GET /admin/type-yards ERROR:'
    );

    console.error(error);
    console.error(error.stack);

    return reply.code(500).send({
      statusCode: 500,
      message: 'Không thể tải trang quản lý loại sân',
      error: error.message
    });
  }
}

/* =========================================================
   GET API
========================================================= */

async function getTypeYardsApi(request, reply) {
  try {
    const db = getDB();

    const {
      search = '',
      categoryId = '',
      status = ''
    } = request.query || {};

    const filter = {};

    /* SEARCH */

    if (String(search).trim()) {
      const keyword = escapeRegex(
        String(search).trim()
      );

      filter.$or = [
        {
          _id: {
            $regex: keyword,
            $options: 'i'
          }
        },
        {
          name: {
            $regex: keyword,
            $options: 'i'
          }
        }
      ];
    }

    /* CATEGORY */

    if (String(categoryId).trim()) {
      filter.categoryId =
        String(categoryId).trim();
    }

    /* STATUS */

    if (String(status).trim()) {
      filter.status =
        String(status).trim();
    }

    /* TYPE YARDS */

    const typeYards = await db
      .collection('type_yards')
      .find(filter)
      .sort({
        createdAt: -1,
        _id: 1
      })
      .toArray();

    /* CATEGORY */

    const categoryIds = [
      ...new Set(
        typeYards
          .map(item => item.categoryId)
          .filter(Boolean)
      )
    ];

    let categories = [];

    if (categoryIds.length > 0) {
      categories = await db
        .collection('categories')
        .find({
          _id: {
            $in: categoryIds
          }
        })
        .toArray();
    }

    const categoryMap = new Map(
      categories.map(category => [
        category._id,
        category
      ])
    );

    /* YARD COUNT */

    let yardCounts = [];

    if (typeYards.length > 0) {
      yardCounts = await db
        .collection('yards')
        .aggregate([
          {
            $match: {
              typeYardId: {
                $in: typeYards.map(
                  item => item._id
                )
              }
            }
          },
          {
            $group: {
              _id: '$typeYardId',
              count: {
                $sum: 1
              }
            }
          }
        ])
        .toArray();
    }

    const yardCountMap = new Map(
      yardCounts.map(item => [
        item._id,
        item.count
      ])
    );

    /* RESULT */

    const result = typeYards.map(item => ({
      ...item,

      category:
        categoryMap.get(
          item.categoryId
        ) || null,

      yardCount:
        yardCountMap.get(
          item._id
        ) || 0
    }));

    return reply.send({
      success: true,
      data: result,
      total: result.length
    });
  } catch (error) {
    console.error(
      'GET /api/admin/type-yards ERROR:'
    );

    console.error(error);
    console.error(error.stack);

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải danh sách loại sân',
      error: error.message
    });
  }
}

/* =========================================================
   DETAIL
========================================================= */

async function showTypeYardDetail(request, reply) {
  try {
    const db = getDB();

    const { id } = request.params;

    if (!TYPE_YARD_REGEX.test(id)) {
      return reply.code(400).send({
        success: false,
        message: 'Mã loại sân không hợp lệ'
      });
    }

    const typeYard = await db
      .collection('type_yards')
      .findOne({
        _id: id
      });

    if (!typeYard) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy loại sân'
      });
    }

    const category = await getCategory(
      db,
      typeYard.categoryId
    );

    const yardCount = await db
      .collection('yards')
      .countDocuments({
        typeYardId: id
      });

    return reply.send({
      success: true,

      data: {
        ...typeYard,
        category,
        yardCount
      }
    });
  } catch (error) {
    console.error(
      'GET TYPE YARD DETAIL ERROR:'
    );

    console.error(error);
    console.error(error.stack);

    return reply.code(500).send({
      success: false,
      message: 'Không thể lấy thông tin loại sân',
      error: error.message
    });
  }
}

/* =========================================================
   CREATE
========================================================= */

async function createTypeYard(request, reply) {
  try {
    const db = getDB();

    const {
      categoryId,
      name
    } = request.body || {};

    /* CATEGORY */

    if (
      !categoryId ||
      !CATEGORY_REGEX.test(categoryId)
    ) {
      return reply.code(400).send({
        success: false,
        message: 'Vui lòng chọn danh mục sân hợp lệ'
      });
    }

    /* NAME */

    if (
      !name ||
      !String(name).trim()
    ) {
      return reply.code(400).send({
        success: false,
        message: 'Tên loại sân không được để trống'
      });
    }

    const cleanName =
      String(name).trim();

    /* CATEGORY EXISTS */

    const category = await getCategory(
      db,
      categoryId
    );

    if (!category) {
      return reply.code(404).send({
        success: false,
        message: 'Danh mục sân không tồn tại'
      });
    }

    /* CATEGORY ACTIVE */

    if (category.status !== 'active') {
      return reply.code(400).send({
        success: false,
        message: 'Danh mục sân đang bị khóa'
      });
    }

    /* DUPLICATE */

    const existed = await db
      .collection('type_yards')
      .findOne({
        categoryId,
        name: cleanName
      });

    if (existed) {
      return reply.code(409).send({
        success: false,
        message:
          'Loại sân này đã tồn tại trong danh mục'
      });
    }

    /* GENERATE ID */

    const typeYardId =
      await generateTypeYardCode(db);

    const now = new Date();

    /* DATA */

    const typeYard = {
      _id: typeYardId,

      categoryId,

      name: cleanName,

      status: 'active',

      createdAt: now,

      updatedAt: now
    };

    await db
      .collection('type_yards')
      .insertOne(typeYard);

    return reply.code(201).send({
      success: true,
      message: 'Thêm loại sân thành công',
      data: typeYard
    });
  } catch (error) {
    console.error(
      'CREATE TYPE YARD ERROR:'
    );

    console.error(error);
    console.error(error.stack);

    return reply.code(500).send({
      success: false,
      message: 'Không thể thêm loại sân',
      error: error.message
    });
  }
}

/* =========================================================
   UPDATE
========================================================= */

async function updateTypeYard(request, reply) {
  try {
    const db = getDB();

    const { id } = request.params;

    const {
      categoryId,
      name
    } = request.body || {};

    /* ID */

    if (!TYPE_YARD_REGEX.test(id)) {
      return reply.code(400).send({
        success: false,
        message: 'Mã loại sân không hợp lệ'
      });
    }

    /* CATEGORY */

    if (
      !categoryId ||
      !CATEGORY_REGEX.test(categoryId)
    ) {
      return reply.code(400).send({
        success: false,
        message: 'Danh mục sân không hợp lệ'
      });
    }

    /* NAME */

    if (
      !name ||
      !String(name).trim()
    ) {
      return reply.code(400).send({
        success: false,
        message: 'Tên loại sân không được để trống'
      });
    }

    const cleanName =
      String(name).trim();

    /* EXISTING */

    const existing = await db
      .collection('type_yards')
      .findOne({
        _id: id
      });

    if (!existing) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy loại sân'
      });
    }

    /* CATEGORY */

    const category = await getCategory(
      db,
      categoryId
    );

    if (!category) {
      return reply.code(404).send({
        success: false,
        message: 'Danh mục sân không tồn tại'
      });
    }

    /* CATEGORY ACTIVE */

    if (category.status !== 'active') {
      return reply.code(400).send({
        success: false,
        message: 'Danh mục sân đang bị khóa'
      });
    }

    /* DUPLICATE */

    const duplicate = await db
      .collection('type_yards')
      .findOne({
        _id: {
          $ne: id
        },

        categoryId,

        name: cleanName
      });

    if (duplicate) {
      return reply.code(409).send({
        success: false,
        message:
          'Loại sân này đã tồn tại'
      });
    }

    /* UPDATE */

    await db
      .collection('type_yards')
      .updateOne(
        {
          _id: id
        },
        {
          $set: {
            categoryId,

            name: cleanName,

            updatedAt: new Date()
          }
        }
      );

    return reply.send({
      success: true,
      message:
        'Cập nhật loại sân thành công'
    });
  } catch (error) {
    console.error(
      'UPDATE TYPE YARD ERROR:'
    );

    console.error(error);
    console.error(error.stack);

    return reply.code(500).send({
      success: false,
      message:
        'Không thể cập nhật loại sân',
      error: error.message
    });
  }
}

/* =========================================================
   UPDATE STATUS
========================================================= */

async function updateTypeYardStatus(
  request,
  reply
) {
  try {
    const db = getDB();

    const { id } = request.params;

    const {
      status
    } = request.body || {};

    /* ID */

    if (!TYPE_YARD_REGEX.test(id)) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã loại sân không hợp lệ'
      });
    }

    /* STATUS */

    if (
      !['active', 'inactive'].includes(status)
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Trạng thái không hợp lệ'
      });
    }

    /* EXISTING */

    const existing = await db
      .collection('type_yards')
      .findOne({
        _id: id
      });

    if (!existing) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy loại sân'
      });
    }

    /* UPDATE STATUS */

    await db
      .collection('type_yards')
      .updateOne(
        {
          _id: id
        },
        {
          $set: {
            status,

            updatedAt: new Date()
          }
        }
      );

    return reply.send({
      success: true,

      message:
        status === 'active'
          ? 'Đã kích hoạt loại sân'
          : 'Đã khóa loại sân'
    });
  } catch (error) {
    console.error(
      'UPDATE TYPE YARD STATUS ERROR:'
    );

    console.error(error);
    console.error(error.stack);

    return reply.code(500).send({
      success: false,
      message:
        'Không thể cập nhật trạng thái',
      error: error.message
    });
  }
}

/* =========================================================
   DELETE
========================================================= */

async function deleteTypeYard(
  request,
  reply
) {
  try {
    const db = getDB();

    const { id } = request.params;

    /* ID */

    if (!TYPE_YARD_REGEX.test(id)) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã loại sân không hợp lệ'
      });
    }

    /* EXISTING */

    const existing = await db
      .collection('type_yards')
      .findOne({
        _id: id
      });

    if (!existing) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy loại sân'
      });
    }

    /* CHECK YARDS */

    const yardCount = await db
      .collection('yards')
      .countDocuments({
        typeYardId: id
      });

    if (yardCount > 0) {
      return reply.code(409).send({
        success: false,
        message:
          `Không thể xóa loại sân vì đang có ${yardCount} sân sử dụng loại sân này`
      });
    }

    /* DELETE */

    await db
      .collection('type_yards')
      .deleteOne({
        _id: id
      });

    return reply.send({
      success: true,
      message:
        'Xóa loại sân thành công'
    });
  } catch (error) {
    console.error(
      'DELETE TYPE YARD ERROR:'
    );

    console.error(error);
    console.error(error.stack);

    return reply.code(500).send({
      success: false,
      message:
        'Không thể xóa loại sân',
      error: error.message
    });
  }
}

/* =========================================================
   EXPORT
========================================================= */

module.exports = {
  getTypeYards,
  getTypeYardsApi,
  showTypeYardDetail,
  createTypeYard,
  updateTypeYard,
  updateTypeYardStatus,
  deleteTypeYard
};