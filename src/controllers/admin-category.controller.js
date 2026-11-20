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

function isValidCategoryId(id) {
  return /^CAT\d{3,}$/.test(String(id));
}

function escapeRegex(value) {
  return String(value).replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );
}

async function generateCategoryCode() {
  const db = getDB();

  const categories = await db
    .collection('categories')
    .find({
      _id: {
        $regex: /^CAT\d+$/
      }
    })
    .toArray();

  let maxNumber = 0;

  for (const category of categories) {
    const match = String(category._id).match(
      /^CAT(\d+)$/
    );

    if (match) {
      const number = parseInt(match[1], 10);

      if (
        !isNaN(number) &&
        number > maxNumber
      ) {
        maxNumber = number;
      }
    }
  }

  return `CAT${String(maxNumber + 1).padStart(3, '0')}`;
}

async function getCategories(request, reply) {
  return reply.view(
    'admin-catagory.pug',
    {
      title: 'Quản lý danh mục',
      user: request.user,
      activePage: 'categories'
    }
  );
}

async function getCategoriesApi(request, reply) {
  try {
    const db = getDB();

    const {
      search = '',
      status = ''
    } = request.query || {};

    const filter = {};

    const keyword =
      String(search).trim();

    /**
     * Tìm kiếm:
     * - CAT001
     * - Tên danh mục
     */
    if (keyword) {
      filter.$or = [
        {
          _id: {
            $regex: escapeRegex(keyword),
            $options: 'i'
          }
        },
        {
          name: {
            $regex: escapeRegex(keyword),
            $options: 'i'
          }
        }
      ];
    }

    /**
     * Lọc trạng thái
     */
    if (status) {
      filter.status =
        String(status);
    }

    /**
     * Lấy danh sách danh mục
     */
    const categories =
      await db
        .collection('categories')
        .find(filter)
        .sort({
          createdAt: -1
        })
        .toArray();

    /**
     * Đếm số chủ sân + số sân
     */
    for (const category of categories) {

      category.totalOwners =
        await db
          .collection('owner_categories')
          .countDocuments({
            categoryId: category._id
          });

      category.totalYards =
        await db
          .collection('yards')
          .countDocuments({
            categoryId: category._id
          });
    }

    return reply.send({
      success: true,
      data: categories,
      total: categories.length
    });

  } catch (error) {

    request.log.error(
      {
        error
      },
      'GET CATEGORIES API ERROR'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể lấy danh sách danh mục',
      error: error.message
    });
  }
}

async function showCategoryDetail(
  request,
  reply
) {
  try {

    const {
      id
    } = request.params;

    /**
     * Kiểm tra mã
     */
    if (!isValidCategoryId(id)) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã danh mục không hợp lệ'
      });
    }

    const db = getDB();

    /**
     * Tìm category
     */
    const category =
      await db
        .collection('categories')
        .findOne({
          _id: id
        });

    if (!category) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy danh mục'
      });
    }

    /**
     * Đếm chủ sân
     */
    const totalOwners =
      await db
        .collection('owner_categories')
        .countDocuments({
          categoryId: id
        });

    /**
     * Đếm sân
     */
    const totalYards =
      await db
        .collection('yards')
        .countDocuments({
          categoryId: id
        });

    return reply.send({
      success: true,
      data: {
        ...category,
        totalOwners,
        totalYards
      }
    });

  } catch (error) {

    request.log.error(
      {
        error
      },
      'SHOW CATEGORY DETAIL ERROR'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể tải danh mục',
      error: error.message
    });
  }
}

async function createCategory(
  request,
  reply
) {
  try {

    const db = getDB();

    const body =
      request.body || {};

    const name =
      body.name;

    /**
     * Kiểm tra tên
     */
    if (
      !name ||
      !String(name).trim()
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Vui lòng nhập tên danh mục'
      });
    }

    const categoryName =
      String(name).trim();

    /**
     * Độ dài
     */
    if (categoryName.length < 2) {
      return reply.code(400).send({
        success: false,
        message:
          'Tên danh mục phải có ít nhất 2 ký tự'
      });
    }

    /**
     * Kiểm tra tên trùng
     */
    const existingCategory =
      await db
        .collection('categories')
        .findOne({
          name: {
            $regex:
              `^${escapeRegex(categoryName)}$`,
            $options: 'i'
          }
        });

    if (existingCategory) {
      return reply.code(409).send({
        success: false,
        message:
          'Tên danh mục đã tồn tại'
      });
    }

    /**
     * Sinh mã CAT
     */
    const categoryId =
      await generateCategoryCode();

    const now =
      new Date();

    /**
     * Dữ liệu category
     */
    const category = {
      _id: categoryId,

      name: categoryName,

      status: 'active',

      createdAt: now,

      updatedAt: now
    };

    /**
     * Insert MongoDB
     */
    await db
      .collection('categories')
      .insertOne(category);

    /**
     * Response
     */
    return reply.code(201).send({
      success: true,

      message:
        `Tạo danh mục ${categoryName} thành công`,

      data: category
    });

  } catch (error) {

    request.log.error(
      {
        error
      },
      'CREATE CATEGORY ERROR'
    );

    return reply.code(500).send({
      success: false,

      message:
        'Không thể tạo danh mục',

      error: error.message
    });
  }
}

async function updateCategory(
  request,
  reply
) {
  try {

    const db = getDB();

    const {
      id
    } = request.params;

    /**
     * Kiểm tra mã
     */
    if (!isValidCategoryId(id)) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã danh mục không hợp lệ'
      });
    }

    /**
     * Tìm category
     */
    const category =
      await db
        .collection('categories')
        .findOne({
          _id: id
        });

    if (!category) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy danh mục'
      });
    }

    const body =
      request.body || {};

    const {
      name
    } = body;

    /**
     * Không có tên mới
     */
    if (
      name === undefined ||
      !String(name).trim()
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Vui lòng nhập tên danh mục'
      });
    }

    const categoryName =
      String(name).trim();

    /**
     * Kiểm tra độ dài
     */
    if (categoryName.length < 2) {
      return reply.code(400).send({
        success: false,
        message:
          'Tên danh mục phải có ít nhất 2 ký tự'
      });
    }

    /**
     * Kiểm tra trùng tên
     */
    const duplicate =
      await db
        .collection('categories')
        .findOne({
          name: {
            $regex:
              `^${escapeRegex(categoryName)}$`,
            $options: 'i'
          },

          _id: {
            $ne: id
          }
        });

    if (duplicate) {
      return reply.code(409).send({
        success: false,
        message:
          'Tên danh mục đã được sử dụng'
      });
    }

    /**
     * Update
     */
    await db
      .collection('categories')
      .updateOne(
        {
          _id: id
        },
        {
          $set: {
            name: categoryName,
            updatedAt: new Date()
          }
        }
      );

    return reply.send({
      success: true,
      message:
        'Cập nhật danh mục thành công'
    });

  } catch (error) {

    request.log.error(
      {
        error
      },
      'UPDATE CATEGORY ERROR'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể cập nhật danh mục',
      error: error.message
    });
  }
}

/**
 * =========================================================
 * THAY ĐỔI TRẠNG THÁI
 *
 * PATCH /api/admin/catalogs/:id/status
 * =========================================================
 */
async function updateCategoryStatus(
  request,
  reply
) {
  try {

    const db = getDB();

    const {
      id
    } = request.params;

    const {
      status
    } = request.body || {};

    /**
     * Trạng thái cho phép
     */
    const allowedStatus = [
      'active',
      'inactive'
    ];

    if (
      !allowedStatus.includes(status)
    ) {
      return reply.code(400).send({
        success: false,
        message:
          'Trạng thái không hợp lệ'
      });
    }

    /**
     * Kiểm tra mã
     */
    if (!isValidCategoryId(id)) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã danh mục không hợp lệ'
      });
    }

    /**
     * Update
     */
    const result =
      await db
        .collection('categories')
        .updateOne(
          {
            _id: id
          },
          {
            $set: {
              status,
              updatedAt:
                new Date()
            }
          }
        );

    if (
      result.matchedCount === 0
    ) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy danh mục'
      });
    }

    return reply.send({
      success: true,
      message:
        'Cập nhật trạng thái thành công'
    });

  } catch (error) {

    request.log.error(
      {
        error
      },
      'UPDATE CATEGORY STATUS ERROR'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể cập nhật trạng thái',
      error: error.message
    });
  }
}

/**
 * =========================================================
 * XÓA DANH MỤC
 *
 * DELETE /api/admin/catalogs/:id
 * =========================================================
 */
async function deleteCategory(
  request,
  reply
) {
  try {

    const db = getDB();

    const {
      id
    } = request.params;

    /**
     * Kiểm tra mã
     */
    if (!isValidCategoryId(id)) {
      return reply.code(400).send({
        success: false,
        message:
          'Mã danh mục không hợp lệ'
      });
    }

    /**
     * Tìm category
     */
    const category =
      await db
        .collection('categories')
        .findOne({
          _id: id
        });

    if (!category) {
      return reply.code(404).send({
        success: false,
        message:
          'Không tìm thấy danh mục'
      });
    }

    /**
     * Đếm owner đang sử dụng
     */
    const totalOwners =
      await db
        .collection('owner_categories')
        .countDocuments({
          categoryId: id
        });

    /**
     * Đếm sân đang sử dụng
     */
    const totalYards =
      await db
        .collection('yards')
        .countDocuments({
          categoryId: id
        });

    /**
     * Nếu đang được sử dụng
     * thì không cho xóa
     */
    if (
      totalOwners > 0 ||
      totalYards > 0
    ) {
      return reply.code(400).send({
        success: false,
        message:
          `Không thể xóa danh mục. Hiện có ${totalOwners} chủ sân và ${totalYards} sân đang sử dụng danh mục này.`
      });
    }

    /**
     * Xóa
     */
    const result =
      await db
        .collection('categories')
        .deleteOne({
          _id: id
        });

    if (
      result.deletedCount === 0
    ) {
      return reply.code(404).send({
        success: false,
        message:
          'Không thể xóa danh mục'
      });
    }

    return reply.send({
      success: true,
      message:
        `Xóa danh mục ${category.name} thành công`
    });

  } catch (error) {

    request.log.error(
      {
        error
      },
      'DELETE CATEGORY ERROR'
    );

    return reply.code(500).send({
      success: false,
      message:
        'Không thể xóa danh mục',
      error: error.message
    });
  }
}

/**
 * =========================================================
 * EXPORT
 * =========================================================
 */
module.exports = {
  getCategories,
  getCategoriesApi,
  showCategoryDetail,
  createCategory,
  updateCategory,
  updateCategoryStatus,
  deleteCategory
};