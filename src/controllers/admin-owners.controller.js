const bcrypt = require('bcrypt');
const mongoose = require('mongoose');

const OWNER_ROLE = 'owner';
const OWNER_STATUS = ['pending', 'active', 'blocked', 'rejected'];

const OWNER_ID_REGEX = /^ON\d{3,}$/;
const CATEGORY_ID_REGEX = /^CAT\d{3,}$/;
const VN_PHONE_REGEX = /^0[35789]\d{8}$/;

// ============================================================
// DATABASE
// ============================================================

function getDB() {
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error('MongoDB chưa được kết nối');
  }

  return db;
}

// ============================================================
// COMMON HELPERS
// ============================================================

function normalizeString(value) {
  if (value === undefined || value === null) {
    return '';
  }

  return String(value).trim();
}

function normalizePhone(value) {
  const raw = normalizeString(value);
  if (!raw) return '';

  return raw
    .replace(/[\s.-]+/g, '')
    .replace(/^\+84/, '0');
}

function isValidOwnerId(value) {
  return OWNER_ID_REGEX.test(normalizeString(value).toUpperCase());
}

function isValidCategoryId(value) {
  return CATEGORY_ID_REGEX.test(normalizeString(value).toUpperCase());
}

function escapeRegex(value) {
  return normalizeString(value).replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );
}

function normalizeCategoryIds(value) {
  let values = value;

  if (values === undefined || values === null || values === '') {
    return [];
  }

  if (!Array.isArray(values)) {
    values = [values];
  }

  return [
    ...new Set(
      values
        .map((item) => normalizeString(item).toUpperCase())
        .filter(Boolean)
    )
  ];
}

function getRequestData(request) {
  const body = request.body || {};

  return {
    name: normalizeString(body.name),
    email: normalizeString(body.email).toLowerCase(),
    password: normalizeString(body.password),
    phone: normalizePhone(body.phone),
    status: normalizeString(body.status).toLowerCase(),
    categoryIds: normalizeCategoryIds(
      body.categoryIds || body.categories
    )
  };
}

function sendError(
  request,
  reply,
  error,
  logLabel,
  publicMessage = 'Đã xảy ra lỗi. Vui lòng thử lại.'
) {
  request.log.error({ err: error }, logLabel);

  if (reply.sent) {
    return reply;
  }

  return reply.code(500).send({
    success: false,
    message: publicMessage
  });
}

function ownerSafeProjection() {
  return {
    password: 0,
    passwordHash: 0,
    refreshToken: 0,
    resetPasswordToken: 0,
    resetPasswordExpires: 0
  };
}

// ============================================================
// GENERATE OWNER ID
// ON001, ON002, ON003...
// ============================================================

async function generateOwnerCode(db) {
  const owners = await db.collection('users')
    .find(
      {
        role: OWNER_ROLE,
        _id: { $type: 'string', $regex: /^ON\d+$/ }
      },
      { projection: { _id: 1 } }
    )
    .toArray();

  let maxNumber = 0;

  for (const owner of owners) {
    const match = String(owner._id).match(/^ON(\d+)$/);

    if (match) {
      maxNumber = Math.max(maxNumber, Number(match[1]));
    }
  }

  return `ON${String(maxNumber + 1).padStart(3, '0')}`;
}

// ============================================================
// OWNER CATEGORIES
// Collection: owner_categories
// Collection: categories
// ============================================================

async function getOwnerCategories(db, ownerId) {
  const mappings = await db.collection('owner_categories')
    .find({ ownerId })
    .toArray();

  if (!mappings.length) {
    return [];
  }

  const categoryIds = [
    ...new Set(
      mappings
        .map((item) => normalizeString(item.categoryId).toUpperCase())
        .filter(Boolean)
    )
  ];

  if (!categoryIds.length) {
    return [];
  }

  const categories = await db.collection('categories')
    .find(
      { _id: { $in: categoryIds } },
      {
        projection: {
          name: 1,
          status: 1
        }
      }
    )
    .toArray();

  const categoryMap = new Map(
    categories.map((category) => [
      String(category._id),
      category
    ])
  );

  return categoryIds
    .map((categoryId) => {
      const category = categoryMap.get(categoryId);

      if (!category) {
        return null;
      }

      return {
        _id: category._id,
        name: category.name || '',
        status: category.status || ''
      };
    })
    .filter(Boolean);
}

async function validateCategories(db, categoryIds) {
  if (!categoryIds.length) {
    return {
      valid: true,
      categories: []
    };
  }

  const invalidIds = categoryIds.filter(
    (id) => !isValidCategoryId(id)
  );

  if (invalidIds.length) {
    return {
      valid: false,
      message: 'Mã danh mục sân không hợp lệ.'
    };
  }

  const categories = await db.collection('categories')
    .find({
      _id: { $in: categoryIds }
    })
    .toArray();

  if (categories.length !== categoryIds.length) {
    return {
      valid: false,
      message: 'Một hoặc nhiều danh mục sân không tồn tại.'
    };
  }

  const inactiveCategory = categories.find(
    (category) =>
      category.status &&
      String(category.status).toLowerCase() !== 'active'
  );

  if (inactiveCategory) {
    return {
      valid: false,
      message: `Danh mục "${inactiveCategory.name || inactiveCategory._id}" không hoạt động.`
    };
  }

  return {
    valid: true,
    categories
  };
}

async function saveOwnerCategories(db, ownerId, categoryIds) {
  const collection = db.collection('owner_categories');

  await collection.deleteMany({ ownerId });

  if (!categoryIds.length) {
    return;
  }

  const now = new Date();

  await collection.insertMany(
    categoryIds.map((categoryId) => ({
      ownerId,
      categoryId,
      createdAt: now,
      updatedAt: now
    }))
  );
}

// ============================================================
// GET OWNER TOTAL YARDS
// ============================================================

async function getOwnerTotalYards(db, ownerId) {
  return db.collection('yards').countDocuments({
    ownerId: ownerId,
    status: 'active'
  });
}

// ============================================================
// 1. RENDER OWNER LIST
// GET /admin/owners
// ============================================================

async function getOwners(request, reply) {
  try {
    const db = getDB();

    const owners = await db.collection('users')
      .find(
        { role: OWNER_ROLE },
        { projection: ownerSafeProjection() }
      )
      .sort({ createdAt: -1, _id: 1 })
      .toArray();

    const results = await Promise.all(
      owners.map(async (owner) => {
        const [totalYards, categories] = await Promise.all([
          getOwnerTotalYards(db, owner._id),
          getOwnerCategories(db, owner._id)
        ]);

        return {
          ...owner,
          totalYards,
          categories
        };
      })
    );

    return reply.view('admin-managers-owner.pug', {
      title: 'Quản lý chủ sân',
      user: request.user,
      activePage: 'owners',
      owners: results
    });
  } catch (error) {
    return sendError(
      request,
      reply,
      error,
      'GET OWNERS PAGE ERROR',
      'Không thể tải danh sách chủ sân.'
    );
  }
}

// ============================================================
// 2. OWNER LIST API
// GET /api/admin/owners
// ============================================================

async function getOwnersApi(request, reply) {
  try {
    const db = getDB();

    const owners = await db.collection('users')
      .find(
        { role: OWNER_ROLE },
        { projection: ownerSafeProjection() }
      )
      .sort({ createdAt: -1, _id: 1 })
      .toArray();

    const results = await Promise.all(
      owners.map(async (owner) => {
        const [totalYards, categories] = await Promise.all([
          getOwnerTotalYards(db, owner._id),
          getOwnerCategories(db, owner._id)
        ]);

        return {
          ...owner,
          totalYards,
          categories
        };
      })
    );

    return reply.send({
      success: true,
      data: results,
      total: results.length
    });
  } catch (error) {
    return sendError(
      request,
      reply,
      error,
      'GET OWNERS API ERROR',
      'Không thể tải danh sách chủ sân.'
    );
  }
}

// ============================================================
// 3. OWNER DETAIL API
// GET /api/admin/owners/:id
// ============================================================

async function getOwnerDetailApi(request, reply) {
  try {
    const id = normalizeString(request.params.id).toUpperCase();

    if (!isValidOwnerId(id)) {
      return reply.code(400).send({
        success: false,
        message: 'Mã chủ sân không hợp lệ.'
      });
    }

    const db = getDB();

    const owner = await db.collection('users').findOne(
      {
        _id: id,
        role: OWNER_ROLE
      },
      {
        projection: ownerSafeProjection()
      }
    );

    if (!owner) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy chủ sân.'
      });
    }

    const [totalYards, categories] = await Promise.all([
      getOwnerTotalYards(db, id),
      getOwnerCategories(db, id)
    ]);

    return reply.send({
      success: true,
      owner: {
        ...owner,
        totalYards,
        categories
      }
    });
  } catch (error) {
    return sendError(
      request,
      reply,
      error,
      'GET OWNER DETAIL API ERROR',
      'Không thể tải thông tin chi tiết chủ sân.'
    );
  }
}

// ============================================================
// 4. RENDER CREATE OWNER PAGE
// GET /admin/owners/create
// ============================================================

async function showCreateOwner(request, reply) {
  try {
    const db = getDB();

    const categories = await db.collection('categories')
      .find({ status: 'active' })
      .sort({ name: 1 })
      .toArray();

    return reply.view('admin-managers-owner-create.pug', {
      title: 'Thêm chủ sân',
      user: request.user,
      activePage: 'owners',
      categories,
      owner: null
    });
  } catch (error) {
    return sendError(
      request,
      reply,
      error,
      'SHOW CREATE OWNER ERROR',
      'Không thể mở trang thêm chủ sân.'
    );
  }
}

// ============================================================
// 5. CREATE OWNER
// POST /api/admin/owners
// ============================================================

async function createOwner(request, reply) {
  try {
    const db = getDB();
    const data = getRequestData(request);

    if (!data.name || !data.email || !data.password || !data.phone) {
      return reply.code(400).send({
        success: false,
        message: 'Vui lòng nhập đầy đủ họ tên, số điện thoại, email và mật khẩu.'
      });
    }

    if (!VN_PHONE_REGEX.test(data.phone)) {
      return reply.code(400).send({
        success: false,
        message: 'Số điện thoại không đúng định dạng.'
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      return reply.code(400).send({
        success: false,
        message: 'Email không đúng định dạng.'
      });
    }

    if (data.password.length < 6) {
      return reply.code(400).send({
        success: false,
        message: 'Mật khẩu phải có ít nhất 6 ký tự.'
      });
    }

    const existingPhone = await db.collection('users').findOne({
      phone: data.phone
    });

    if (existingPhone) {
      return reply.code(409).send({
        success: false,
        message: 'Số điện thoại này đã được sử dụng bởi tài khoản khác.'
      });
    }

    const existingEmail = await db.collection('users').findOne({
      email: data.email
    });

    if (existingEmail) {
      return reply.code(409).send({
        success: false,
        message: 'Email này đã được sử dụng.'
      });
    }

    const categoryValidation = await validateCategories(
      db,
      data.categoryIds
    );

    if (!categoryValidation.valid) {
      return reply.code(400).send({
        success: false,
        message: categoryValidation.message
      });
    }

    const ownerId = await generateOwnerCode(db);
    const passwordHash = await bcrypt.hash(data.password, 10);
    const now = new Date();

    const owner = {
      _id: ownerId,
      name: data.name,
      email: data.email,
      passwordHash,
      phone: data.phone,
      role: OWNER_ROLE,
      status: 'active',
      createdAt: now,
      updatedAt: now
    };

    await db.collection('users').insertOne(owner);

    try {
      await saveOwnerCategories(db, ownerId, data.categoryIds);
    } catch (categoryError) {
      await db.collection('users').deleteOne({ _id: ownerId });
      throw categoryError;
    }

    return reply.code(201).send({
      success: true,
      message: 'Tạo chủ sân thành công.',
      data: {
        _id: ownerId,
        name: owner.name,
        email: owner.email,
        phone: owner.phone,
        role: owner.role,
        status: owner.status,
        createdAt: owner.createdAt,
        categories: categoryValidation.categories
      }
    });
  } catch (error) {
    if (error && error.code === 11000) {
      const keyPattern = error.keyPattern || {};
      if (Object.prototype.hasOwnProperty.call(keyPattern, 'phone')) {
        return reply.code(409).send({
          success: false,
          message: 'Số điện thoại này đã được sử dụng.'
        });
      }
      if (Object.prototype.hasOwnProperty.call(keyPattern, 'email')) {
        return reply.code(409).send({
          success: false,
          message: 'Email đã tồn tại.'
        });
      }
      return reply.code(409).send({
        success: false,
        message: 'Mã chủ sân, số điện thoại hoặc email đã tồn tại.'
      });
    }

    return sendError(
      request,
      reply,
      error,
      'CREATE OWNER ERROR',
      'Không thể tạo chủ sân.'
    );
  }
}

// ============================================================
// 6. RENDER EDIT OWNER PAGE
// GET /admin/owners/:id/edit
// ============================================================

async function showEditOwner(request, reply) {
  try {
    const id = normalizeString(request.params.id).toUpperCase();

    if (!isValidOwnerId(id)) {
      return reply.code(400).send({
        success: false,
        message: 'Mã chủ sân không hợp lệ.'
      });
    }

    const db = getDB();

    const owner = await db.collection('users').findOne(
      {
        _id: id,
        role: OWNER_ROLE
      },
      {
        projection: ownerSafeProjection()
      }
    );

    if (!owner) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy chủ sân.'
      });
    }

    const [categories, ownerCategories] = await Promise.all([
      db.collection('categories')
        .find({ status: 'active' })
        .sort({ name: 1 })
        .toArray(),
      getOwnerCategories(db, id)
    ]);

    const selectedCategoryIds = ownerCategories.map(
      (category) => String(category._id)
    );

    return reply.view('admin-managers-owner-edit.pug', {
      title: 'Chỉnh sửa chủ sân',
      user: request.user,
      activePage: 'owners',
      owner,
      categories,
      selectedCategoryIds
    });
  } catch (error) {
    return sendError(
      request,
      reply,
      error,
      'SHOW EDIT OWNER ERROR',
      'Không thể mở trang chỉnh sửa chủ sân.'
    );
  }
}

// ============================================================
// 7. UPDATE OWNER
// PUT /api/admin/owners/:id
// ============================================================

async function updateOwner(request, reply) {
  try {
    const id = normalizeString(request.params.id).toUpperCase();

    if (!isValidOwnerId(id)) {
      return reply.code(400).send({
        success: false,
        message: 'Mã chủ sân không hợp lệ.'
      });
    }

    const db = getDB();
    const data = getRequestData(request);

    const owner = await db.collection('users').findOne({
      _id: id,
      role: OWNER_ROLE
    });

    if (!owner) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy chủ sân.'
      });
    }

    if (!data.name || !data.email || !data.phone) {
      return reply.code(400).send({
        success: false,
        message: 'Họ tên, số điện thoại và email không được để trống.'
      });
    }

    if (!VN_PHONE_REGEX.test(data.phone)) {
      return reply.code(400).send({
        success: false,
        message: 'Số điện thoại không đúng định dạng.'
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      return reply.code(400).send({
        success: false,
        message: 'Email không đúng định dạng.'
      });
    }

    const duplicatePhone = await db.collection('users').findOne({
      phone: data.phone,
      _id: { $ne: id }
    });

    if (duplicatePhone) {
      return reply.code(409).send({
        success: false,
        message: 'Số điện thoại này đã được sử dụng bởi tài khoản khác.'
      });
    }

    const duplicateEmail = await db.collection('users').findOne({
      email: data.email,
      _id: { $ne: id }
    });

    if (duplicateEmail) {
      return reply.code(409).send({
        success: false,
        message: 'Email này đã được sử dụng bởi tài khoản khác.'
      });
    }

    const categoryValidation = await validateCategories(
      db,
      data.categoryIds
    );

    if (!categoryValidation.valid) {
      return reply.code(400).send({
        success: false,
        message: categoryValidation.message
      });
    }

    const updateFields = {
      name: data.name,
      email: data.email,
      phone: data.phone,
      updatedAt: new Date()
    };

    if (data.password) {
      if (data.password.length < 6) {
        return reply.code(400).send({
          success: false,
          message: 'Mật khẩu mới phải có ít nhất 6 ký tự.'
        });
      }

      updateFields.passwordHash = await bcrypt.hash(
        data.password,
        10
      );
    }

    const userUpdate = {
      $set: updateFields
    };

    if (data.password) {
      userUpdate.$inc = { tokenVersion: 1 };
    }

    await db.collection('users').updateOne(
      {
        _id: id,
        role: OWNER_ROLE
      },
      userUpdate
    );

    await saveOwnerCategories(db, id, data.categoryIds);

    return reply.send({
      success: true,
      message: 'Cập nhật chủ sân thành công.',
      data: {
        _id: id,
        name: updateFields.name,
        email: updateFields.email,
        phone: updateFields.phone,
        updatedAt: updateFields.updatedAt,
        categories: categoryValidation.categories
      }
    });
  } catch (error) {
    if (error && error.code === 11000) {
      const keyPattern = error.keyPattern || {};
      if (Object.prototype.hasOwnProperty.call(keyPattern, 'phone')) {
        return reply.code(409).send({
          success: false,
          message: 'Số điện thoại đã được sử dụng.'
        });
      }
      return reply.code(409).send({
        success: false,
        message: 'Email đã được sử dụng.'
      });
    }

    return sendError(
      request,
      reply,
      error,
      'UPDATE OWNER ERROR',
      'Không thể cập nhật thông tin chủ sân.'
    );
  }
}

// ============================================================
// 8. UPDATE OWNER STATUS
// PATCH /api/admin/owners/:id/status
// ============================================================

async function updateOwnerStatus(request, reply) {
  try {
    const id = normalizeString(request.params.id).toUpperCase();
    const status = normalizeString(
      request.body && request.body.status
    ).toLowerCase();

    if (!isValidOwnerId(id)) {
      return reply.code(400).send({
        success: false,
        message: 'Mã chủ sân không hợp lệ.'
      });
    }

    if (!OWNER_STATUS.includes(status)) {
      return reply.code(400).send({
        success: false,
        message: 'Trạng thái chủ sân không hợp lệ.',
        allowedStatuses: OWNER_STATUS
      });
    }

    const db = getDB();

    const result = await db.collection('users').updateOne(
      {
        _id: id,
        role: OWNER_ROLE
      },
      {
        $set: {
          status,
          updatedAt: new Date()
        }
      }
    );

    if (!result.matchedCount) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy chủ sân.'
      });
    }

    return reply.send({
      success: true,
      message: 'Cập nhật trạng thái chủ sân thành công.',
      data: {
        _id: id,
        status
      }
    });
  } catch (error) {
    return sendError(
      request,
      reply,
      error,
      'UPDATE OWNER STATUS ERROR',
      'Không thể cập nhật trạng thái chủ sân.'
    );
  }
}

// ============================================================
// 9. DELETE OWNER
// DELETE /api/admin/owners/:id
// ============================================================

async function deleteOwner(request, reply) {
  try {
    const id = normalizeString(request.params.id).toUpperCase();

    if (!isValidOwnerId(id)) {
      return reply.code(400).send({
        success: false,
        message: 'Mã chủ sân không hợp lệ.'
      });
    }

    const db = getDB();

    const owner = await db.collection('users').findOne({
      _id: id,
      role: OWNER_ROLE
    });

    if (!owner) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy chủ sân.'
      });
    }

    const totalYards = await getOwnerTotalYards(db, id);

    if (totalYards > 0) {
      return reply.code(409).send({
        success: false,
        message: 'Không thể xóa chủ sân đang quản lý sân. Hãy chuyển hoặc xóa các sân trước.',
        totalYards
      });
    }

    await db.collection('users').deleteOne({
      _id: id,
      role: OWNER_ROLE
    });

    await db.collection('owner_categories').deleteMany({
      ownerId: id
    });

    return reply.send({
      success: true,
      message: 'Xóa chủ sân thành công.',
      data: {
        _id: id
      }
    });
  } catch (error) {
    return sendError(
      request,
      reply,
      error,
      'DELETE OWNER ERROR',
      'Không thể xóa chủ sân.'
    );
  }
}

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  getOwners,
  getOwnersApi,
  getOwnerDetailApi,
  showCreateOwner,
  createOwner,
  showEditOwner,
  updateOwner,
  updateOwnerStatus,
  deleteOwner
};