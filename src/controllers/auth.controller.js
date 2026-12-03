const User = require('../models/user.model');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// =====================================================
// TẠO MÃ KHÁCH HÀNG
// KH001, KH002, KH003...
// =====================================================

async function generateCustomerId() {
  const lastCustomer = await User.findOne(
    {
      role: 'customer',
      _id: /^KH\d+$/
    }
  )
    .sort({ _id: -1 })
    .lean();

  if (!lastCustomer) {
    return 'KH001';
  }

  const lastId = String(lastCustomer._id);
  const number = parseInt(lastId.replace('KH', ''), 10);
  const nextNumber = number + 1;

  return `KH${String(nextNumber).padStart(3, '0')}`;
}

// =====================================================
// CHUẨN HÓA SỐ ĐIỆN THOẠI
// =====================================================

function normalizePhone(phone) {
  if (typeof phone !== 'string') {
    return '';
  }

  return phone
    .trim()
    .replace(/[\s.-]+/g, '')
    .replace(/^\+84/, '0');
}

// =====================================================
// CHUẨN HÓA INPUT ĐĂNG KÝ
// =====================================================

function normalizeRegisterInput(name, email, password, phone) {
  const normalizedName =
    typeof name === 'string'
      ? name.trim()
      : '';

  const normalizedEmail =
    typeof email === 'string'
      ? email.trim().toLowerCase()
      : '';

  const normalizedPassword =
    typeof password === 'string'
      ? password
      : '';

  const normalizedPhone = normalizePhone(phone);

  return {
    normalizedName,
    normalizedEmail,
    normalizedPassword,
    normalizedPhone
  };
}

// =====================================================
// ĐĂNG KÝ
// =====================================================

async function register(req, reply) {
  try {
    const {
      name,
      email,
      password,
      phone
    } = req.body;

    const {
      normalizedName,
      normalizedEmail,
      normalizedPassword,
      normalizedPhone
    } = normalizeRegisterInput(
      name,
      email,
      password,
      phone
    );

    // -------------------------------------------------
    // VALIDATE
    // -------------------------------------------------

    if (
      !normalizedName ||
      !normalizedPhone ||
      !normalizedPassword
    ) {
      return reply.code(400).send({
        error: 'Vui lòng nhập đầy đủ họ tên, số điện thoại và mật khẩu!'
      });
    }

    if (!/^0[0-9]{8,10}$/.test(normalizedPhone)) {
      return reply.code(400).send({
        error: 'Số điện thoại không hợp lệ!'
      });
    }

    if (normalizedPassword.length < 6) {
      return reply.code(400).send({
        error: 'Mật khẩu phải có ít nhất 6 ký tự!'
      });
    }

    // -------------------------------------------------
    // KIỂM TRA SỐ ĐIỆN THOẠI & EMAIL (NẾU CÓ)
    // -------------------------------------------------

    const existingPhoneUser = await User.findOne({
      phone: normalizedPhone
    });

    if (existingPhoneUser) {
      return reply.code(400).send({
        error: 'Số điện thoại này đã được đăng ký bởi tài khoản khác!'
      });
    }

    if (normalizedEmail) {
      const existingEmailUser = await User.findOne({
        email: normalizedEmail
      });

      if (existingEmailUser) {
        return reply.code(400).send({
          error: 'Email này đã được đăng ký bởi tài khoản khác!'
        });
      }
    }

    // -------------------------------------------------
    // HASH PASSWORD
    // -------------------------------------------------

    const passwordHash = await bcrypt.hash(
      normalizedPassword,
      10
    );

    // -------------------------------------------------
    // TẠO MÃ KHÁCH HÀNG
    // KH001, KH002, KH003...
    // -------------------------------------------------

    const customerId = await generateCustomerId();

    console.log(
      '[REGISTER] Customer ID:',
      customerId
    );

    // -------------------------------------------------
    // TẠO USER
    // -------------------------------------------------

    const userDoc = {
      _id: customerId,
      name: normalizedName,
      phone: normalizedPhone,
      passwordHash: passwordHash,
      role: 'customer',
      status: 'active'
    };

    if (normalizedEmail) {
      userDoc.email = normalizedEmail;
    }

    const newUser = new User(userDoc);
    await newUser.save();

    // -------------------------------------------------
    // RESPONSE
    // -------------------------------------------------

    const userResponse = newUser.toObject();
    delete userResponse.passwordHash;

    return reply.code(201).send({
      message: 'Đăng ký tài khoản thành công!',
      data: userResponse
    });
  } catch (error) {
    console.error(
      'REGISTER ERROR:',
      error
    );

    return reply.code(500).send({
      error: 'Lỗi server nội bộ khi đăng ký!'
    });
  }
}

// =====================================================
// CHUẨN HÓA LOGIN
// =====================================================

function normalizeLoginInput(phone, password) {
  const normalizedPhone = normalizePhone(phone);
  const normalizedPassword =
    typeof password === 'string'
      ? password
      : '';

  return {
    normalizedPhone,
    normalizedPassword
  };
}

// =====================================================
// ĐĂNG NHẬP
// =====================================================

async function login(req, reply) {
  try {
    const {
      phone,
      password
    } = req.body;

    const {
      normalizedPhone,
      normalizedPassword
    } = normalizeLoginInput(
      phone,
      password
    );

    if (
      !normalizedPhone ||
      !normalizedPassword
    ) {
      return reply.code(400).send({
        error: 'Vui lòng nhập số điện thoại và mật khẩu!'
      });
    }

    // -------------------------------------------------
    // TÌM USER
    // -------------------------------------------------

    const user = await User.findOne({
      phone: normalizedPhone
    });

    if (!user) {
      return reply.code(400).send({
        error: 'Số điện thoại hoặc mật khẩu không chính xác!'
      });
    }

    // -------------------------------------------------
    // KIỂM TRA PASSWORD
    // -------------------------------------------------

    const isMatch = await bcrypt.compare(
      normalizedPassword,
      user.passwordHash
    );

    if (!isMatch) {
      return reply.code(400).send({
        error: 'Số điện thoại hoặc mật khẩu không chính xác!'
      });
    }

    // -------------------------------------------------
    // KIỂM TRA STATUS
    // -------------------------------------------------

    if (user.status === 'blocked') {
      return reply.code(403).send({
        error: 'Tài khoản của bạn đã bị khóa!'
      });
    }

    if (user.status === 'rejected') {
      return reply.code(403).send({
        error: 'Tài khoản của bạn đã bị từ chối!'
      });
    }

    // -------------------------------------------------
    // JWT SECRET
    // -------------------------------------------------

    const jwtSecret = process.env.JWT_SECRET;

    if (!jwtSecret) {
      console.error(
        'JWT_SECRET chưa được cấu hình trong file .env'
      );

      return reply.code(500).send({
        error: 'Server chưa được cấu hình JWT_SECRET!'
      });
    }

    // -------------------------------------------------
    // USER ID
    // -------------------------------------------------

    if (
      user._id === undefined ||
      user._id === null
    ) {
      console.error(
        'LOGIN ERROR: User không có _id hợp lệ:',
        user
      );

      return reply.code(500).send({
        error: 'Tài khoản không có ID hợp lệ trong cơ sở dữ liệu!'
      });
    }

    const userId = String(user._id);

    // -------------------------------------------------
    // TẠO JWT
    // -------------------------------------------------

    const token = jwt.sign(
      {
        id: userId,
        userId: userId,
        phone: user.phone,
        email: user.email,
        role: user.role,
        tokenVersion: Number.isSafeInteger(user.tokenVersion)
          ? user.tokenVersion
          : 0
      },
      jwtSecret,
      {
        expiresIn: '1d'
      }
    );

    // -------------------------------------------------
    // COOKIE
    // -------------------------------------------------

    reply.setCookie(
      'token',
      token,
      {
        httpOnly: true,
        path: '/',
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 24 * 60 * 60
      }
    );

    // -------------------------------------------------
    // RESPONSE
    // -------------------------------------------------

    return reply.code(200).send({
      message: 'Đăng nhập thành công!',
      token,
      user: {
        id: userId,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error(
      'LOGIN ERROR:',
      error
    );

    return reply.code(500).send({
      error: 'Lỗi server nội bộ khi đăng nhập!'
    });
  }
}

// =====================================================
// QUÊN MẬT KHẨU ĐƠN GIẢN (SĐT + HỌ TÊN)
// =====================================================

async function resetPasswordByPhoneAndName(req, reply) {
  try {
    const {
      phone,
      name,
      newPassword,
      confirmPassword
    } = req.body || {};

    const normalizedPhone = normalizePhone(phone);
    const normalizedName =
      typeof name === 'string'
        ? name.trim().replace(/\s+/g, ' ').toLowerCase()
        : '';
    const normalizedNewPassword =
      typeof newPassword === 'string'
        ? newPassword
        : '';
    const normalizedConfirmPassword =
      typeof confirmPassword === 'string'
        ? confirmPassword
        : '';

    if (!normalizedPhone || !normalizedName || !normalizedNewPassword) {
      return reply.code(400).send({
        error: 'Vui lòng nhập đầy đủ số điện thoại, họ tên và mật khẩu mới!'
      });
    }

    if (!/^0[0-9]{8,10}$/.test(normalizedPhone)) {
      return reply.code(400).send({
        error: 'Số điện thoại không hợp lệ!'
      });
    }

    if (normalizedNewPassword.length < 6) {
      return reply.code(400).send({
        error: 'Mật khẩu mới phải có ít nhất 6 ký tự!'
      });
    }

    if (
      normalizedConfirmPassword !== '' &&
      normalizedNewPassword !== normalizedConfirmPassword
    ) {
      return reply.code(400).send({
        error: 'Xác nhận mật khẩu mới không khớp!'
      });
    }

    const user = await User.findOne({ phone: normalizedPhone });
    const storedName = String(user?.name || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();

    if (!user || !storedName || storedName !== normalizedName) {
      return reply.code(400).send({
        error: 'Số điện thoại hoặc họ tên không chính xác!'
      });
    }

    if (user.status === 'blocked') {
      return reply.code(403).send({
        error: 'Tài khoản của bạn đã bị khóa!'
      });
    }

    if (user.status === 'rejected') {
      return reply.code(403).send({
        error: 'Tài khoản của bạn đã bị từ chối!'
      });
    }

    user.passwordHash = await bcrypt.hash(normalizedNewPassword, 10);
    user.tokenVersion = Number.isSafeInteger(user.tokenVersion)
      ? user.tokenVersion + 1
      : 1;
    user.updatedAt = new Date();

    await user.save();
    reply.clearCookie('token', { path: '/' });

    return reply.code(200).send({
      message: 'Đổi mật khẩu thành công! Vui lòng đăng nhập lại.'
    });
  } catch (error) {
    console.error(
      'RESET PASSWORD ERROR:',
      error
    );

    return reply.code(500).send({
      error: 'Lỗi server nội bộ khi đổi mật khẩu!'
    });
  }
}

module.exports = {
  register,
  login,
  resetPasswordByPhoneAndName
};