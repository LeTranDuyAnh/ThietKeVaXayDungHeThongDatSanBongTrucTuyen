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


  const lastId =
    String(lastCustomer._id);


  const number =
    parseInt(
      lastId.replace('KH', ''),
      10
    );


  const nextNumber =
    number + 1;


  return `KH${String(nextNumber).padStart(3, '0')}`;
}


// =====================================================
// CHUẨN HÓA INPUT ĐĂNG KÝ
// =====================================================

function normalizeRegisterInput(
  name,
  email,
  password,
  phone
) {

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


  const normalizedPhone =
    typeof phone === 'string'
      ? phone.trim()
      : '';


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
    } =
      normalizeRegisterInput(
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
      !normalizedEmail ||
      !normalizedPassword
    ) {

      return reply.code(400).send({
        error:
          'Vui lòng nhập đầy đủ họ tên, email và mật khẩu!'
      });
    }


    if (
      normalizedPassword.length < 6
    ) {

      return reply.code(400).send({
        error:
          'Mật khẩu phải có ít nhất 6 ký tự!'
      });
    }


    // -------------------------------------------------
    // KIỂM TRA EMAIL
    // -------------------------------------------------

    const existingUser =
      await User.findOne({
        email: normalizedEmail
      });


    if (existingUser) {

      return reply.code(400).send({
        error:
          'Email này đã được đăng ký bởi tài khoản khác!'
      });
    }


    // -------------------------------------------------
    // HASH PASSWORD
    // -------------------------------------------------

    const passwordHash =
      await bcrypt.hash(
        normalizedPassword,
        10
      );


    // -------------------------------------------------
    // TẠO MÃ KHÁCH HÀNG
    //
    // KH001
    // KH002
    // KH003
    // ...
    // -------------------------------------------------

    const customerId =
      await generateCustomerId();


    console.log(
      '[REGISTER] Customer ID:',
      customerId
    );


    // -------------------------------------------------
    // TẠO USER
    // -------------------------------------------------

    const newUser =
      new User({

        _id:
          customerId,

        name:
          normalizedName,

        email:
          normalizedEmail,

        passwordHash:
          passwordHash,

        phone:
          normalizedPhone,

        role:
          'customer',

        status:
          'active'

      });


    await newUser.save();


    // -------------------------------------------------
    // RESPONSE
    // -------------------------------------------------

    const userResponse =
      newUser.toObject();


    delete userResponse.passwordHash;


    return reply.code(201).send({

      message:
        'Đăng ký tài khoản thành công!',

      data:
        userResponse

    });


  } catch (error) {

    console.error(
      'REGISTER ERROR:',
      error
    );


    return reply.code(500).send({

      error:
        'Lỗi server nội bộ khi đăng ký!'

    });
  }
}


// =====================================================
// CHUẨN HÓA LOGIN
// =====================================================

function normalizeLoginInput(
  email,
  password
) {

  const normalizedEmail =
    typeof email === 'string'
      ? email.trim().toLowerCase()
      : '';


  const normalizedPassword =
    typeof password === 'string'
      ? password
      : '';


  return {
    normalizedEmail,
    normalizedPassword
  };
}


// =====================================================
// ĐĂNG NHẬP
// =====================================================

async function login(req, reply) {

  try {

    const {
      email,
      password
    } = req.body;


    const {
      normalizedEmail,
      normalizedPassword
    } =
      normalizeLoginInput(
        email,
        password
      );


    if (
      !normalizedEmail ||
      !normalizedPassword
    ) {

      return reply.code(400).send({
        error:
          'Vui lòng nhập email và mật khẩu!'
      });
    }


    // -------------------------------------------------
    // TÌM USER
    // -------------------------------------------------

    const user =
      await User.findOne({
        email:
          normalizedEmail
      });


    if (!user) {

      return reply.code(400).send({
        error:
          'Email hoặc mật khẩu không chính xác!'
      });
    }


    // -------------------------------------------------
    // KIỂM TRA PASSWORD
    // -------------------------------------------------

    const isMatch =
      await bcrypt.compare(
        normalizedPassword,
        user.passwordHash
      );


    if (!isMatch) {

      return reply.code(400).send({
        error:
          'Email hoặc mật khẩu không chính xác!'
      });
    }


    // -------------------------------------------------
    // KIỂM TRA STATUS
    // -------------------------------------------------

    if (user.status === 'blocked') {

      return reply.code(403).send({
        error:
          'Tài khoản của bạn đã bị khóa!'
      });
    }


    if (user.status === 'rejected') {

      return reply.code(403).send({
        error:
          'Tài khoản của bạn đã bị từ chối!'
      });
    }


    // -------------------------------------------------
    // JWT SECRET
    // -------------------------------------------------

    const jwtSecret =
      process.env.JWT_SECRET;


    if (!jwtSecret) {

      console.error(
        'JWT_SECRET chưa được cấu hình trong file .env'
      );


      return reply.code(500).send({
        error:
          'Server chưa được cấu hình JWT_SECRET!'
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
        error:
          'Tài khoản không có ID hợp lệ trong cơ sở dữ liệu!'
      });
    }


    const userId =
      String(user._id);


    // -------------------------------------------------
    // DEBUG
    // -------------------------------------------------

    console.log(
      '================================='
    );

    console.log(
      'LOGIN SUCCESS'
    );

    console.log(
      'User ID:',
      userId
    );

    console.log(
      'Email:',
      user.email
    );

    console.log(
      'Role:',
      user.role
    );

    console.log(
      '================================='
    );


    // -------------------------------------------------
    // TẠO JWT
    // -------------------------------------------------

    const token =
      jwt.sign(

        {
          id:
            userId,

          userId:
            userId,

          email:
            user.email,

          role:
            user.role,

          tokenVersion:
            Number.isSafeInteger(user.tokenVersion) ? user.tokenVersion : 0
        },

        jwtSecret,

        {
          expiresIn:
            '1d'
        }

      );


    // -------------------------------------------------
    // COOKIE
    // -------------------------------------------------

    reply.setCookie(

      'token',

      token,

      {
        httpOnly:
          true,

        path:
          '/',

        secure:
          process.env.NODE_ENV === 'production',

        sameSite:
          'lax',

        maxAge:
          24 * 60 * 60
      }

    );


    // -------------------------------------------------
    // RESPONSE
    // -------------------------------------------------

    return reply.code(200).send({

      message:
        'Đăng nhập thành công!',

      token,

      user: {

        id:
          userId,

        name:
          user.name,

        email:
          user.email,

        phone:
          user.phone,

        role:
          user.role

      }

    });


  } catch (error) {

    console.error(
      'LOGIN ERROR:',
      error
    );


    return reply.code(500).send({

      error:
        'Lỗi server nội bộ khi đăng nhập!'

    });
  }
}


module.exports = {
  register,
  login
};