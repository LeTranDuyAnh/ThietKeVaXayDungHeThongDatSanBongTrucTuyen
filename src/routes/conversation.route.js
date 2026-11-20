const { verifyJWT, verifyRole } = require('../middleware/auth.middleware');
const controller = require('../controllers/conversation.controller');

async function conversationRoutes(fastify) {
  fastify.get('/api/customer/yards/:yardId/conversation', { preHandler: verifyRole('customer') }, controller.getCustomerConversation);
  fastify.post('/api/customer/yards/:yardId/conversation/messages', { preHandler: verifyRole('customer') }, controller.sendCustomerMessage);
  fastify.get('/owner/messages', { preHandler: verifyRole('owner') }, async (request, reply) => reply.view('owner-messages.pug', { title: 'Tin nhắn khách hàng - SportHub', activePage: 'tin-nhan', user: request.user }));
  fastify.get('/api/owner/conversations', { preHandler: verifyRole('owner') }, controller.listOwnerConversations);
  fastify.get('/api/owner/conversations/unread-count', { preHandler: verifyRole('owner') }, controller.unreadCount);
  fastify.get('/api/owner/conversations/:conversationId', { preHandler: verifyRole('owner') }, controller.getOwnerConversation);
  fastify.post('/api/owner/conversations/:yardId/:customerId/messages', { preHandler: verifyRole('owner') }, controller.sendOwnerMessage);
}

module.exports = conversationRoutes;