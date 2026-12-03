const Conversation = require('../models/conversation.model');
const Yard = require('../models/yard.model');
const User = require('../models/user.model');
const Booking = require('../models/booking.model');

const NO_BOOKING_CLAIM_CATEGORY =
  'Đã đóng tiền nhưng đơn hủy do hết thời gian (chưa có mã đơn)';

const idOf = (request) =>
  String(request.user?.id || request.user?.userId || request.user?._id || '').trim();

const UNAPPROVED_STATUSES = new Set(['holding', 'pending_payment', 'pending']);

function normalizeAttachments(body = {}) {
  const result = [];
  const evidenceList = Array.isArray(body.evidenceImages) ? body.evidenceImages : [];
  const qrList = Array.isArray(body.qrImages) ? body.qrImages : [];

  for (const item of evidenceList) {
    const url = String(item?.url || item || '').trim();
    if (url) {
      result.push({
        kind: 'evidence',
        url,
        name: String(item?.name || 'Ảnh minh chứng')
      });
    }
  }

  for (const item of qrList) {
    const url = String(item?.url || item || '').trim();
    if (url) {
      result.push({
        kind: 'qr',
        url,
        name: String(item?.name || 'Ảnh mã QR')
      });
    }
  }

  return result;
}

async function getCustomerConversationContext(request, reply) {
  try {
    const customerId = idOf(request);
    const bookings = await Booking.find({ customer: customerId })
      .sort({ createdAt: -1 })
      .lean();

    const yardIdsFromBookings = [
      ...new Set(bookings.map((b) => String(b.yard || '').trim()).filter(Boolean))
    ];

    const yards = await Yard.find({
      $or: [{ status: 'active' }, { _id: { $in: yardIdsFromBookings } }]
    })
      .select('_id name ownerId status')
      .lean();

    const yardMap = new Map(yards.map((y) => [String(y._id), y]));

    const formattedBookings = bookings.map((b) => {
      const yId = String(b.yard || '').trim();
      const status = String(b.status || '').trim();
      return {
        _id: String(b._id),
        bookingCode: String(b.bookingCode || b._id || ''),
        yardId: yId,
        yardName: yardMap.get(yId)?.name || 'Sân thể thao',
        date: b.date || '',
        startTime: b.startTime || '',
        endTime: b.endTime || '',
        status,
        canRemind: UNAPPROVED_STATUSES.has(status.toLowerCase()),
        totalPrice: Number(b.totalPrice || 0)
      };
    });

    return reply.send({
      success: true,
      data: {
        yards: yards.filter((y) => y.status === 'active').map((y) => ({
          _id: String(y._id),
          name: y.name
        })),
        bookings: formattedBookings
      }
    });
  } catch (error) {
    request.log.error(error, 'GET CUSTOMER CONVERSATION CONTEXT ERROR');
    return reply.code(500).send({
      success: false,
      message: 'Không thể tải danh sách sân và đơn đặt.'
    });
  }
}

async function sendMessage(request, reply, senderRole) {
  const userId = idOf(request);
  const yardId = String(request.params.yardId || '').trim();
  const requestType = ['chat', 'reminder', 'refund_claim'].includes(request.body?.requestType)
    ? request.body.requestType
    : 'chat';
  const bookingId = String(request.body?.bookingId || '').trim();
  const claimCategory = String(request.body?.claimCategory || '').trim();
  const attachments = senderRole === 'customer' ? normalizeAttachments(request.body) : [];

  const isNoBookingClaim =
    senderRole === 'customer' &&
    requestType === 'refund_claim' &&
    claimCategory === NO_BOOKING_CLAIM_CATEGORY;

  const yard = await Yard.findById(yardId).select('_id name ownerId status').lean();
  if (!yard || yard.status !== 'active') {
    return reply.code(404).send({ success: false, message: 'Không tìm thấy sân đang hoạt động.' });
  }

  let bookingCode = String(request.body?.bookingCode || '').trim();

  if (senderRole === 'customer' && (requestType === 'reminder' || requestType === 'refund_claim')) {
    if (!bookingId && !isNoBookingClaim) {
      return reply.code(400).send({
        success: false,
        message: 'Vui lòng chọn đơn đặt sân.'
      });
    }

    if (bookingId) {
      const booking = await Booking.findOne({
        _id: bookingId,
        customer: userId,
        yard: yardId
      }).lean();

      if (!booking) {
        return reply.code(404).send({
          success: false,
          message: 'Không tìm thấy đơn đặt thuộc tài khoản của bạn tại sân này.'
        });
      }

      bookingCode = String(booking.bookingCode || booking._id || '');

      if (requestType === 'reminder') {
        const st = String(booking.status || '').toLowerCase();
        if (!UNAPPROVED_STATUSES.has(st)) {
          return reply.code(400).send({
            success: false,
            message: 'Chỉ có thể gửi nhắc nhở duyệt đơn cho đơn chưa được duyệt.'
          });
        }
      }
    } else if (isNoBookingClaim && !bookingCode) {
      bookingCode = 'Chưa có mã đơn';
    }

    if (requestType === 'refund_claim') {
      if (!claimCategory) {
        return reply.code(400).send({
          success: false,
          message: 'Vui lòng chọn loại khiếu nại.'
        });
      }

      const hasEvidence = attachments.some((a) => a.kind === 'evidence');
      const hasQr = attachments.some((a) => a.kind === 'qr');
      if (!hasEvidence || !hasQr) {
        return reply.code(400).send({
          success: false,
          message: 'Khiếu nại hoàn tiền cần có đủ ảnh minh chứng và ảnh mã QR.'
        });
      }
    }
  }

  const rawContent = String(request.body?.content || '').trim();
  let content = rawContent;

  if (!content && senderRole === 'customer' && requestType === 'reminder') {
    content = `Nhắc nhở chủ sân duyệt đơn ${bookingCode}.`;
  }
  if (!content && senderRole === 'customer' && requestType === 'refund_claim') {
    content = bookingCode
      ? `Yêu cầu khiếu nại hoàn tiền (${claimCategory}) cho đơn ${bookingCode}.`
      : `Yêu cầu khiếu nại hoàn tiền (${claimCategory}).`;
  } else if (
    content &&
    senderRole === 'customer' &&
    requestType === 'refund_claim' &&
    claimCategory &&
    !content.startsWith(`[${claimCategory}]`)
  ) {
    content = `[${claimCategory}] ${content}`;
  }

  if (!content || content.length > 2000) {
    return reply.code(400).send({
      success: false,
      message: 'Vui lòng nhập nội dung từ 1 đến 2000 ký tự.'
    });
  }

  let conversation;
  if (senderRole === 'customer') {
    if (String(yard.ownerId) === userId) {
      return reply.code(400).send({
        success: false,
        message: 'Chủ sân không thể tự nhắn cho mình.'
      });
    }
    conversation = await Conversation.findOneAndUpdate(
      { yardId, customerId: userId },
      { $setOnInsert: { yardId, ownerId: String(yard.ownerId), customerId: userId } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } else {
    conversation = await Conversation.findOne({
      yardId,
      ownerId: userId,
      customerId: String(request.params.customerId || '')
    });
    if (!conversation) {
      return reply.code(404).send({
        success: false,
        message: 'Không tìm thấy cuộc trò chuyện.'
      });
    }
  }

  const user = await User.findById(userId).select('name').lean();
  const message = {
    senderId: userId,
    senderRole,
    senderName: user?.name || (senderRole === 'owner' ? 'Chủ sân' : 'Khách hàng'),
    requestType,
    claimCategory,
    bookingId: bookingId || null,
    bookingCode,
    content,
    attachments
  };

  conversation.messages.push(message);
  conversation.lastMessageAt = new Date();
  conversation.lastSenderRole = senderRole;
  if (senderRole === 'customer') conversation.ownerReadAt = null;
  else conversation.customerReadAt = null;

  await conversation.save();

  return reply.code(201).send({
    success: true,
    data: {
      conversationId: String(conversation._id),
      message: conversation.messages[conversation.messages.length - 1]
    }
  });
}

async function getCustomerConversation(request, reply) {
  const yardId = String(request.params.yardId || '').trim();
  const yard = await Yard.findOne({ _id: yardId, status: 'active' }).select('_id ownerId name').lean();
  if (!yard) {
    return reply.code(404).send({ success: false, message: 'Không tìm thấy sân.' });
  }
  if (String(yard.ownerId) === idOf(request)) {
    return reply.code(403).send({ success: false, message: 'Chủ sân không thể mở hộp thư khách hàng.' });
  }

  let conversation = await Conversation.findOne({ yardId, customerId: idOf(request) });
  if (conversation && conversation.lastSenderRole === 'owner') {
    conversation.customerReadAt = new Date();
    await conversation.save();
  }

  return {
    success: true,
    data: conversation
      ? { _id: conversation._id, messages: conversation.messages }
      : { _id: null, messages: [] },
    yard: { _id: yard._id, name: yard.name }
  };
}

async function sendCustomerMessage(request, reply) {
  return sendMessage(request, reply, 'customer');
}

async function sendOwnerMessage(request, reply) {
  return sendMessage(request, reply, 'owner');
}

async function listOwnerConversations(request) {
  const ownerId = idOf(request);
  const conversations = await Conversation.find({ ownerId }).sort({ lastMessageAt: -1 }).lean();
  const ids = [...new Set(conversations.map((item) => item.customerId))];
  const customers = await User.find({ _id: { $in: ids } }).select('_id name email').lean();
  const customerMap = new Map(customers.map((customer) => [String(customer._id), customer]));
  const yardIds = [...new Set(conversations.map((item) => item.yardId))];
  const yards = await Yard.find({ _id: { $in: yardIds } }).select('_id name').lean();
  const yardMap = new Map(yards.map((yard) => [String(yard._id), yard]));

  const data = conversations.map((item) => {
    const last = item.messages[item.messages.length - 1];
    return {
      _id: String(item._id),
      yardId: item.yardId,
      yardName: yardMap.get(item.yardId)?.name || 'Sân đã xóa',
      customerId: item.customerId,
      customerName: customerMap.get(item.customerId)?.name || 'Khách hàng',
      lastMessage: last?.content || '',
      lastMessageAt: item.lastMessageAt,
      unread: item.lastSenderRole === 'customer' && !item.ownerReadAt
    };
  });

  return { success: true, data };
}

async function getOwnerConversation(request, reply) {
  const conversation = await Conversation.findOne({
    _id: request.params.conversationId,
    ownerId: idOf(request)
  });
  if (!conversation) {
    return reply.code(404).send({ success: false, message: 'Không tìm thấy cuộc trò chuyện.' });
  }
  conversation.ownerReadAt = new Date();
  await conversation.save();

  const customer = await User.findById(conversation.customerId).select('name').lean();
  const yard = await Yard.findById(conversation.yardId).select('name').lean();

  return {
    success: true,
    data: {
      _id: String(conversation._id),
      yardId: conversation.yardId,
      yardName: yard?.name || 'Sân đã xóa',
      customerId: conversation.customerId,
      customerName: customer?.name || 'Khách hàng',
      messages: conversation.messages
    }
  };
}

async function unreadCount(request) {
  const count = await Conversation.countDocuments({
    ownerId: idOf(request),
    lastSenderRole: 'customer',
    ownerReadAt: null
  });
  return { success: true, count };
}

module.exports = {
  getCustomerConversationContext,
  getCustomerConversation,
  sendCustomerMessage,
  listOwnerConversations,
  getOwnerConversation,
  sendOwnerMessage,
  unreadCount
};