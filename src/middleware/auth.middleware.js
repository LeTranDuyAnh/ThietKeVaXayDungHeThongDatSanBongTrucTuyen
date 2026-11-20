const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'your_secret_key';
}

function extractToken(request) {
  const authHeader = request.headers?.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }

  if (request.cookies?.token) {
    return String(request.cookies.token).trim();
  }

  // Also support deployments without cookie parsing middleware.
  const cookieHeader = request.headers?.cookie || '';
  const tokenCookie = cookieHeader
    .split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith('token='));

  return tokenCookie ? decodeURIComponent(tokenCookie.slice(6)) : null;
}

function isBrowserPageRequest(request) {
  return request.method === 'GET' &&
    String(request.headers?.accept || '').includes('text/html');
}

function requireLogin(request, reply, message) {
  reply.clearCookie('token', { path: '/' });

  if (isBrowserPageRequest(request)) {
    return reply.redirect('/auth?mode=login');
  }

  return reply.code(401).send({
    success: false,
    error: message || 'Vui lòng đăng nhập để tiếp tục.'
  });
}

async function verifyJWT(request, reply) {
  try {
    const token = extractToken(request);

    if (!token) {
      return requireLogin(request, reply);
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const userId = decoded.userId || decoded.id;

    if (!userId) {
      return requireLogin(request, reply, 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.');
    }

    // Load the current account state on every request so status changes take
    // effect immediately for tokens that were issued before the change.
    const profile = await User.findById(userId)
      .select('name email role status tokenVersion avatar venueName businessName')
      .lean();

    if (!profile) {
      return requireLogin(request, reply);
    }

    // Accounts must remain active after login. Fail closed for pending,
    // blocked, rejected, or unknown statuses and clear any browser session.
    if (profile.status !== 'active') {
      return requireLogin(
        request,
        reply,
        'Tài khoản không còn hoạt động. Vui lòng liên hệ quản trị viên.'
      );
    }

    // Accept legacy tokens as version 0, then reject them after the account
    // increments its version during logout or a password change.
    const tokenVersion = Number.isSafeInteger(decoded.tokenVersion)
      ? decoded.tokenVersion
      : 0;
    const currentTokenVersion = Number.isSafeInteger(profile.tokenVersion)
      ? profile.tokenVersion
      : 0;

    if (tokenVersion !== currentTokenVersion) {
      return requireLogin(
        request,
        reply,
        'Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.'
      );
    }

    request.user = {
      ...profile,
      id: String(profile._id),
      userId: String(profile._id)
    };
  } catch (error) {
    request.log?.warn({ err: error }, 'Authentication failed');

    if (error.name === 'TokenExpiredError') {
      return requireLogin(request, reply, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }

    if (error.name === 'JsonWebTokenError' || error.name === 'CastError') {
      return requireLogin(request, reply, 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.');
    }

    return reply.code(500).send({
      success: false,
      error: 'Không thể xác thực tài khoản lúc này.'
    });
  }
}

function verifyRole(requiredRole) {
  return async (request, reply) => {
    await verifyJWT(request, reply);

    if (reply.sent) {
      return;
    }

    if (request.user.role !== requiredRole) {
      return reply.code(403).send({
        success: false,
        error: 'Bạn không có quyền truy cập khu vực này.'
      });
    }
  };
}

module.exports = {
  verifyJWT,
  verifyRole
};