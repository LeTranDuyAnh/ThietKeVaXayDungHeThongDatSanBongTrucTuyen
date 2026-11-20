const {
  getOwnerPosts,
  getOwnerPostsApi,
  showCreatePost,
  createPost,
  showEditPost,
  updatePost,
  getPostDetail,
  togglePostStatus,
  deletePost
} = require('../controllers/owner-posts.controller.js');

const {
  verifyRole
} = require('../middleware/auth.middleware.js');


async function ownerPostsRoutes(fastify, options) {

  // ================================
  // PAGE - DANH SÁCH BÀI VIẾT
  // ================================
  fastify.get(
    '/owner/posts',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerPosts
  );


  // ================================
  // PAGE - TẠO BÀI VIẾT
  // ================================
  fastify.get(
    '/owner/posts/create',
    {
      preHandler: verifyRole('owner')
    },
    showCreatePost
  );


  // ================================
  // API - TẠO BÀI VIẾT
  // ================================
  fastify.post(
    '/api/owner/posts',
    {
      preHandler: verifyRole('owner')
    },
    createPost
  );


  // ================================
  // PAGE - CHỈNH SỬA
  // ================================
  fastify.get(
    '/owner/posts/:id/edit',
    {
      preHandler: verifyRole('owner')
    },
    showEditPost
  );


  // ================================
  // API - CẬP NHẬT
  // ================================
  fastify.put(
    '/api/owner/posts/:id',
    {
      preHandler: verifyRole('owner')
    },
    updatePost
  );


  // ================================
  // API - DANH SÁCH
  // ================================
  fastify.get(
    '/api/owner/posts',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerPostsApi
  );


  // ================================
  // API - CHI TIẾT
  // ================================
  fastify.get(
    '/api/owner/posts/:id',
    {
      preHandler: verifyRole('owner')
    },
    getPostDetail
  );


  // ================================
  // API - ĐỔI TRẠNG THÁI
  // ================================
  fastify.patch(
    '/api/owner/posts/:id/status',
    {
      preHandler: verifyRole('owner')
    },
    togglePostStatus
  );


  // ================================
  // API - XÓA
  // ================================
  fastify.delete(
    '/api/owner/posts/:id',
    {
      preHandler: verifyRole('owner')
    },
    deletePost
  );
}


module.exports = ownerPostsRoutes;