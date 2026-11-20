
const bcrypt = require('bcrypt');
const User = require('../models/user.model');

function getCurrentUserId(request) {
  return request.user?.userId ||
    request.user?.id ||
    request.user?._id ||
    null;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// ============================================================
// HIỂN THỊ TRANG CÀI ĐẶT TÀI KHOẢN ADMIN
// ============================================================
async function renderAdminSettings(request, reply) {
  try {
    const userId = getCurrentUserId(request);

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message: 'Vui lòng đăng nhập lại.'
      });
    }

    const admin = await User.findById(userId)
      .select('_id name email phone role status createdAt updatedAt')
      .lean();

    if (!admin || admin.role !== 'admin') {
      return reply.code(403).send({
        success: false,
        message: 'Không tìm thấy tài khoản Admin hợp lệ.'
      });
    }

    return reply.view('/admin-settings.pug', {
      title: 'Cài đặt tài khoản - SportHub',
      user: request.user || admin,
      admin
    });
  } catch (error) {
    request.log.error(
      { err: error },
      'Lỗi hiển thị cài đặt tài khoản Admin'
    );

    return reply.code(500).send({
      success: false,
      message: 'Không thể tải trang cài đặt tài khoản.'
    });
  }
}

// ============================================================
// LẤY THÔNG TIN TÀI KHOẢN ADMIN ĐANG ĐĂNG NHẬP
// ============================================================
async function getAdminProfile(request, reply) {
  try {
    const userId = getCurrentUserId(request);

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message: 'Vui lòng đăng nhập lại.'
      });
    }

    const admin = await User.findById(userId)
      .select('_id name email phone role status createdAt updatedAt')
      .lean();

    if (!admin || admin.role !== 'admin') {
      return reply.code(403).send({
        success: false,
        message: 'Bạn không có quyền thực hiện thao tác này.'
      });
    }

    return reply.send({
      success: true,
      data: admin
    });
  } catch (error) {
    request.log.error({ err: error }, 'Lỗi lấy hồ sơ Admin');

    return reply.code(500).send({
      success: false,
      message: 'Không thể lấy thông tin tài khoản.'
    });
  }
}

// ============================================================
// CẬP NHẬT HỌ TÊN, EMAIL, SỐ ĐIỆN THOẠI
// ============================================================
async function updateAdminProfile(request, reply) {
  try {
    const userId = getCurrentUserId(request);
    const body = request.body || {};

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message: 'Vui lòng đăng nhập lại.'
      });
    }

    const admin = await User.findById(userId);

    if (!admin || admin.role !== 'admin') {
      return reply.code(403).send({
        success: false,
        message: 'Bạn không có quyền thực hiện thao tác này.'
      });
    }

    const name = String(body.name || '').trim();
    const email = normalizeEmail(body.email);
    const phone = String(body.phone || '').trim();

    if (!name) {
      return reply.code(400).send({
        success: false,
        message: 'Họ tên không được để trống.'
      });
    }

    if (name.length > 100) {
      return reply.code(400).send({
        success: false,
        message: 'Họ tên không được vượt quá 100 ký tự.'
      });
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply.code(400).send({
        success: false,
        message: 'Địa chỉ email không hợp lệ.'
      });
    }

    if (phone.length < 8 || phone.length > 20 ||
        !/^[0-9+\s().-]+$/.test(phone)) {
      return reply.code(400).send({
        success: false,
        message: 'Số điện thoại phải có 8–20 ký tự hợp lệ.'
      });
    }

    // Chỉ kiểm tra email của tài khoản khác.
    const existingEmail = await User.findOne({
      email,
      _id: { $ne: admin._id }
    }).select('_id').lean();

    if (existingEmail) {
      return reply.code(409).send({
        success: false,
        message: 'Email này đã được sử dụng bởi tài khoản khác.'
      });
    }

    // Chỉ cập nhật các trường hồ sơ được phép.
    // Không nhận _id, role, status hoặc passwordHash từ client.
    admin.name = name;
    admin.email = email;
    admin.phone = phone;

    await admin.save();

    return reply.send({
      success: true,
      message: 'Cập nhật thông tin tài khoản thành công.',
      data: {
        _id: admin._id,
        name: admin.name,
        email: admin.email,
        phone: admin.phone,
        role: admin.role,
        status: admin.status,
        updatedAt: admin.updatedAt
      }
    });
  } catch (error) {
    if (error.code === 11000) {
      return reply.code(409).send({
        success: false,
        message: 'Email này đã được sử dụng.'
      });
    }

    request.log.error({ err: error }, 'Lỗi cập nhật hồ sơ Admin');

    return reply.code(500).send({
      success: false,
      message: 'Không thể cập nhật thông tin tài khoản.'
    });
  }
}

// ============================================================
// ĐỔI MẬT KHẨU
// ============================================================
async function changeAdminPassword(request, reply) {
  try {
    const userId = getCurrentUserId(request);
    const body = request.body || {};

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message: 'Vui lòng đăng nhập lại.'
      });
    }

    const admin = await User.findById(userId);

    if (!admin || admin.role !== 'admin') {
      return reply.code(403).send({
        success: false,
        message: 'Bạn không có quyền thực hiện thao tác này.'
      });
    }

    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (!currentPassword || !newPassword || !confirmPassword) {
      return reply.code(400).send({
        success: false,
        message: 'Vui lòng nhập đầy đủ các trường mật khẩu.'
      });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return reply.code(400).send({
        success: false,
        message: 'Mật khẩu mới phải có từ 8 đến 128 ký tự.'
      });
    }

    if (newPassword !== confirmPassword) {
      return reply.code(400).send({
        success: false,
        message: 'Mật khẩu xác nhận không khớp.'
      });
    }

    const isCurrentPasswordCorrect = await bcrypt.compare(
      currentPassword,
      admin.passwordHash
    );

    if (!isCurrentPasswordCorrect) {
      return reply.code(400).send({
        success: false,
        message: 'Mật khẩu hiện tại không chính xác.'
      });
    }

    const isSamePassword = await bcrypt.compare(
      newPassword,
      admin.passwordHash
    );

    if (isSamePassword) {
      return reply.code(400).send({
        success: false,
        message: 'Mật khẩu mới phải khác mật khẩu hiện tại.'
      });
    }

    admin.passwordHash = await bcrypt.hash(newPassword, 12);
    admin.tokenVersion = (Number.isSafeInteger(admin.tokenVersion)
      ? admin.tokenVersion
      : 0) + 1;
    await admin.save();

    return reply.send({
      success: true,
      message: 'Đổi mật khẩu thành công.'
    });
  } catch (error) {
    request.log.error({ err: error }, 'Lỗi đổi mật khẩu Admin');

    return reply.code(500).send({
      success: false,
      message: 'Không thể đổi mật khẩu lúc này.'
    });
  }
}

module.exports = {
  renderAdminSettings,
  getAdminProfile,
  updateAdminProfile,
  changeAdminPassword
};