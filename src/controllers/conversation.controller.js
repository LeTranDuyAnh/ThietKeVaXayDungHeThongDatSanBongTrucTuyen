const Conversation = require('../models/conversation.model');
const Yard = require('../models/yard.model');
const User = require('../models/user.model');

const idOf = (request) => String(request.user?.id || request.user?.userId || request.user?._id || '').trim();

async function sendMessage(request, reply, senderRole) {
  const userId = idOf(request);
  const yardId = String(request.params.yardId || '').trim();
  const content = String(request.body?.content || '').trim();
  if (!content || content.length > 2000) return reply.code(400).send({ success: false, message: 'Viết tin nhắn từ 1 đến 2000 ký tự.' });

  const yard = await Yard.findById(yardId).select('_id name ownerId status').lean();
  if (!yard || yard.status !== 'active') return reply.code(404).send({ success: false, message: 'Không tìm thấy sân đang hoạt động.' });

  let conversation;
  if (senderRole === 'customer') {
    if (String(yard.ownerId) === userId) return reply.code(400).send({ success: false, message: 'Chủ sân không thể tự nhắn cho mình.' });
    conversation = await Conversation.findOneAndUpdate(
      { yardId, customerId: userId },
      { $setOnInsert: { yardId, ownerId: String(yard.ownerId), customerId: userId } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } else {
    conversation = await Conversation.findOne({ yardId, ownerId: userId, customerId: String(request.params.customerId || '') });
    if (!conversation) return reply.code(404).send({ success: false, message: 'Không tìm thấy cuộc trò chuyện.' });
  }

  const user = await User.findById(userId).select('name').lean();
  const message = { senderId: userId, senderRole, senderName: user?.name || (senderRole === 'owner' ? 'Chủ sân' : 'Khách hàng'), content };
  conversation.messages.push(message);
  conversation.lastMessageAt = new Date();
  conversation.lastSenderRole = senderRole;
  if (senderRole === 'customer') conversation.ownerReadAt = null;
  else conversation.customerReadAt = null;
  await conversation.save();
  return reply.code(201).send({ success: true, data: { conversationId: String(conversation._id), message: conversation.messages[conversation.messages.length - 1] } });
}

async function getCustomerConversation(request, reply) {
  const yardId = String(request.params.yardId || '').trim();
  const yard = await Yard.findOne({ _id: yardId, status: 'active' }).select('_id ownerId name').lean();
  if (!yard) return reply.code(404).send({ success: false, message: 'Không tìm thấy sân.' });
  if (String(yard.ownerId) === idOf(request)) return reply.code(403).send({ success: false, message: 'Chủ sân không thể mở hộp thư khách hàng.' });
  let conversation = await Conversation.findOne({ yardId, customerId: idOf(request) });
  if (conversation && conversation.lastSenderRole === 'owner') {
    conversation.customerReadAt = new Date();
    await conversation.save();
  }
  return { success: true, data: conversation ? { _id: conversation._id, messages: conversation.messages } : { _id: null, messages: [] }, yard: { _id: yard._id, name: yard.name } };
}

async function sendCustomerMessage(request, reply) { return sendMessage(request, reply, 'customer'); }
async function sendOwnerMessage(request, reply) { return sendMessage(request, reply, 'owner'); }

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
    return { _id: String(item._id), yardId: item.yardId, yardName: yardMap.get(item.yardId)?.name || 'Sân đã xóa', customerId: item.customerId, customerName: customerMap.get(item.customerId)?.name || 'Khách hàng', lastMessage: last?.content || '', lastMessageAt: item.lastMessageAt, unread: item.lastSenderRole === 'customer' && !item.ownerReadAt };
  });
  return { success: true, data };
}

async function getOwnerConversation(request, reply) {
  const conversation = await Conversation.findOne({ _id: request.params.conversationId, ownerId: idOf(request) });
  if (!conversation) return reply.code(404).send({ success: false, message: 'Không tìm thấy cuộc trò chuyện.' });
  conversation.ownerReadAt = new Date();
  await conversation.save();
  const customer = await User.findById(conversation.customerId).select('name').lean();
  const yard = await Yard.findById(conversation.yardId).select('name').lean();
  return { success: true, data: { _id: String(conversation._id), yardId: conversation.yardId, yardName: yard?.name || 'Sân đã xóa', customerId: conversation.customerId, customerName: customer?.name || 'Khách hàng', messages: conversation.messages } };
}

async function unreadCount(request) {
  const count = await Conversation.countDocuments({ ownerId: idOf(request), lastSenderRole: 'customer', ownerReadAt: null });
  return { success: true, count };
}

module.exports = { getCustomerConversation, sendCustomerMessage, listOwnerConversations, getOwnerConversation, sendOwnerMessage, unreadCount };