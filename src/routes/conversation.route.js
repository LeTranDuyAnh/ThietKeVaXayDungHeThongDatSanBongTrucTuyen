const { verifyJWT, verifyRole } = require('../middleware/auth.middleware');
const controller = require('../controllers/conversation.controller');

async function conversationRoutes(fastify) {
  // Trang conversation dùng chung cho khách & chủ sân
  fastify.get(
    '/conversation',
    { preHandler: verifyJWT },
    async (request, reply) => {
      const role = String(request.user?.role || '').toLowerCase();
      if (!['customer', 'owner'].includes(role)) {
        return reply.code(403).send({ success: false, message: 'Không có quyền truy cập.' });
      }
      return reply.view('conversation.pug', {
        title: 'Trao đổi & Hỗ trợ đơn sân - SportHub',
        activePage: 'tin-nhan',
        user: request.user,
        userRole: role
      });
    }
  );

  // Khách hàng: danh sách sân & đơn đã đặt để chọn khi nhắc duyệt / khiếu nại
  fastify.get(
    '/api/customer/conversation/context',
    { preHandler: verifyRole('customer') },
    controller.getCustomerConversationContext
  );

  // Khách hàng: lấy & gửi tin nhắn / nhắc nhở / khiếu nại
  fastify.get(
    '/api/customer/yards/:yardId/conversation',
    { preHandler: verifyRole('customer') },
    controller.getCustomerConversation
  );
  fastify.post(
    '/api/customer/yards/:yardId/conversation/messages',
    { preHandler: verifyRole('customer') },
    controller.sendCustomerMessage
  );

  // Chủ sân: giữ nguyên các route cũ & trỏ /owner/messages nếu cần
  fastify.get(
    '/owner/messages',
    { preHandler: verifyRole('owner') },
    async (request, reply) => {
      return reply.view('owner-messages.pug', {
        title: 'Tin nhắn khách hàng - SportHub',
        activePage: 'tin-nhan',
        user: request.user,
        userRole: 'owner'
      });
    }
  );
  fastify.get('/api/owner/conversations', { preHandler: verifyRole('owner') }, controller.listOwnerConversations);
  fastify.get('/api/owner/conversations/unread-count', { preHandler: verifyRole('owner') }, controller.unreadCount);
  fastify.get('/api/owner/conversations/:conversationId', { preHandler: verifyRole('owner') }, controller.getOwnerConversation);
  fastify.post('/api/owner/conversations/:yardId/:customerId/messages', { preHandler: verifyRole('owner') }, controller.sendOwnerMessage);
}

module.exports = conversationRoutes;