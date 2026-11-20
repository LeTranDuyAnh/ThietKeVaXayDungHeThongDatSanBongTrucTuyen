const User = require('../models/user.model');
const Category = require('../models/category.model');
const bcrypt = require('bcrypt');

// ============================================================
// HELPER: LẤY ID NGƯỜI DÙNG ĐANG ĐĂNG NHẬP
// ============================================================

function getLoggedInUserId(request) {
  const user = request.user || request.auth || {};

  return String(
    user.userId ||
    user.id ||
    user._id ||
    user.sub ||
    request.userId ||
    ''
  ).trim();
}

// ============================================================
// HELPER: TRẢ VỀ JSON
// ============================================================

function sendJson(reply, statusCode, success, message, data = {}) {
  return reply.code(statusCode).send({
    success,
    message,
    ...data
  });
}

// ============================================================
// HELPER: LẤY DANH MỤC ĐANG HOẠT ĐỘNG
// ============================================================

async function getOwnerCategories() {
  return Category.find({
    status: 'active'
  })
    .select('_id name status createdAt updatedAt')
    .sort({ name: 1 })
    .lean();
}

// ============================================================
// GET /owner/settings
// HIỂN THỊ TRANG CÀI ĐẶT
// ============================================================

async function renderOwnerSettings(request, reply) {
  try {
    const userId = getLoggedInUserId(request);

    if (!userId) {
      return reply.redirect('/auth?mode=login');
    }

    const [user, ownerCategories] = await Promise.all([
      User.findById(userId)
        .select('-password -passwordHash')
        .lean(),

      getOwnerCategories()
    ]);

    if (!user) {
      return reply.code(404).view('owner-settings.pug', {
        title: 'Cài đặt tài khoản',
        activePage: 'cai-dat',
        user: request.user || {},
        settingsUser: {},
        ownerCategories: [],
        error: 'Không tìm thấy tài khoản.'
      });
    }

    return reply.view('owner-settings.pug', {
      title: 'Cài đặt tài khoản',
      activePage: 'cai-dat',
      user: request.user || user,
      settingsUser: user,
      ownerCategories,
      success: request.query?.success || '',
      error: request.query?.error || ''
    });
  } catch (error) {
    request.log?.error(error);

    // Nếu trang bị lỗi do truy vấn danh mục,
    // vẫn thử hiển thị thông tin tài khoản.
    try {
      const userId = getLoggedInUserId(request);

      const user = userId
        ? await User.findById(userId)
            .select('-password -passwordHash')
            .lean()
        : null;

      return reply.code(500).view('owner-settings.pug', {
        title: 'Cài đặt tài khoản',
        activePage: 'cai-dat',
        user: request.user || user || {},
        settingsUser: user || {},
        ownerCategories: [],
        error: 'Không thể tải đầy đủ thông tin cài đặt.'
      });
    } catch (renderError) {
      request.log?.error(renderError);

      return reply.code(500).send({
        success: false,
        message: 'Không thể tải trang cài đặt.'
      });
    }
  }
}

// ============================================================
// POST /owner/settings/profile
// CẬP NHẬT THÔNG TIN TÀI KHOẢN
// ============================================================

async function updateOwnerProfile(request, reply) {
  try {
    const userId = getLoggedInUserId(request);

    if (!userId) {
      return sendJson(
        reply,
        401,
        false,
        'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.'
      );
    }

    const body = request.body || {};

    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();

    // Kiểm tra dữ liệu đầu vào
    if (!name || !email) {
      return sendJson(
        reply,
        400,
        false,
        'Vui lòng nhập đầy đủ họ tên và email.'
      );
    }

    if (name.length > 100) {
      return sendJson(
        reply,
        400,
        false,
        'Họ tên không được vượt quá 100 ký tự.'
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(email)) {
      return sendJson(
        reply,
        400,
        false,
        'Địa chỉ email không hợp lệ.'
      );
    }

    if (email.length > 254) {
      return sendJson(
        reply,
        400,
        false,
        'Email không được vượt quá 254 ký tự.'
      );
    }

    if (phone && !/^[0-9+\s().-]{9,20}$/.test(phone)) {
      return sendJson(
        reply,
        400,
        false,
        'Số điện thoại không hợp lệ.'
      );
    }

    // Tìm tài khoản
    const user = await User.findById(userId);

    if (!user) {
      return sendJson(
        reply,
        404,
        false,
        'Không tìm thấy tài khoản cần cập nhật.'
      );
    }

    // Không cho phép email trùng với tài khoản khác
    const duplicateEmail = await User.findOne({
      email,
      _id: { $ne: userId }
    }).select('_id');

    if (duplicateEmail) {
      return sendJson(
        reply,
        409,
        false,
        'Email này đã được sử dụng bởi tài khoản khác.'
      );
    }

    user.name = name;
    user.email = email;
    user.phone = phone;

    await user.save();

    return sendJson(
      reply,
      200,
      true,
      'Cập nhật thông tin tài khoản thành công.'
    );
  } catch (error) {
    request.log?.error(error);

    if (error.code === 11000) {
      return sendJson(
        reply,
        409,
        false,
        'Email hoặc thông tin định danh đã tồn tại.'
      );
    }

    if (error.name === 'ValidationError') {
      return sendJson(
        reply,
        400,
        false,
        'Thông tin cập nhật không hợp lệ.'
      );
    }

    return sendJson(
      reply,
      500,
      false,
      'Có lỗi xảy ra khi cập nhật tài khoản.'
    );
  }
}

// ============================================================
// POST /owner/settings/password
// ĐỔI MẬT KHẨU
// ============================================================

async function changeOwnerPassword(request, reply) {
  try {
    const userId = getLoggedInUserId(request);

    if (!userId) {
      return sendJson(
        reply,
        401,
        false,
        'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.'
      );
    }

    const body = request.body || {};

    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (!currentPassword || !newPassword || !confirmPassword) {
      return sendJson(
        reply,
        400,
        false,
        'Vui lòng nhập đầy đủ các trường mật khẩu.'
      );
    }

    if (newPassword.length < 8) {
      return sendJson(
        reply,
        400,
        false,
        'Mật khẩu mới phải có ít nhất 8 ký tự.'
      );
    }

    if (newPassword.length > 128) {
      return sendJson(
        reply,
        400,
        false,
        'Mật khẩu mới không được vượt quá 128 ký tự.'
      );
    }

    if (newPassword !== confirmPassword) {
      return sendJson(
        reply,
        400,
        false,
        'Mật khẩu xác nhận không khớp.'
      );
    }

    if (currentPassword === newPassword) {
      return sendJson(
        reply,
        400,
        false,
        'Mật khẩu mới phải khác mật khẩu hiện tại.'
      );
    }

    // Đọc trường mật khẩu được khai báo trong User model.
    // Cần bảo đảm User model sử dụng đúng tên trường đang lưu hash.
    const user = await User.findById(userId)
      .select('+password +passwordHash');

    if (!user) {
      return sendJson(
        reply,
        404,
        false,
        'Không tìm thấy tài khoản.'
      );
    }

    // Hỗ trợ hai tên trường phổ biến.
    const passwordField = user.password
      ? 'password'
      : user.passwordHash
        ? 'passwordHash'
        : null;

    if (!passwordField) {
      request.log?.error(
        'Không tìm thấy trường mật khẩu trong User model.'
      );

      return sendJson(
        reply,
        500,
        false,
        'Không đọc được thông tin mật khẩu. Vui lòng kiểm tra User model.'
      );
    }

    const storedPassword = user[passwordField];

    const isPasswordValid = await bcrypt.compare(
      currentPassword,
      storedPassword
    );

    if (!isPasswordValid) {
      return sendJson(
        reply,
        400,
        false,
        'Mật khẩu hiện tại không chính xác.'
      );
    }

    user[passwordField] = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (Number.isSafeInteger(user.tokenVersion)
      ? user.tokenVersion
      : 0) + 1;

    await user.save();

    return sendJson(
      reply,
      200,
      true,
      'Đổi mật khẩu thành công.'
    );
  } catch (error) {
    request.log?.error(error);

    return sendJson(
      reply,
      500,
      false,
      'Có lỗi xảy ra khi đổi mật khẩu.'
    );
  }
}

// ============================================================
// EXPORT
// ============================================================

module.exports = {
  renderOwnerSettings,
  updateOwnerProfile,
  changeOwnerPassword
};