const {
  getOwnerFields,
  getOwnerFieldsApi,

  showCreateField,
  createField,

  showEditField,
  updateField,

  getFieldDetail,

  toggleFieldStatus,

  deleteField,

  // API dùng cho form
  getOwnerCategories,
  getOwnerTypeYards,
  getOwnerAreas

} = require(
  '../controllers/owner-fields.controller.js'
);

const {
  verifyRole
} = require(
  '../middleware/auth.middleware.js'
);
const ownerFieldBlocks = require('../controllers/owner-field-blocks.controller.js');


async function ownerFieldsRoutes(
  fastify,
  options
) {


  fastify.get(
    '/owner-fields',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerFields
  );

  fastify.get('/owner/blocked-slots', { preHandler: verifyRole('owner') }, ownerFieldBlocks.renderPage);

  fastify.get('/api/owner-fields/:yardId/sub-fields/:subFieldId/blocks', { preHandler: verifyRole('owner') }, ownerFieldBlocks.getBlocks);
  fastify.post('/api/owner-fields/:yardId/sub-fields/:subFieldId/blocks', { preHandler: verifyRole('owner') }, ownerFieldBlocks.createBlocks);
  fastify.delete('/api/owner-fields/:yardId/sub-fields/:subFieldId/blocks/:blockId', { preHandler: verifyRole('owner') }, ownerFieldBlocks.deleteBlock);


  // =========================================================
  // OWNER - FORM THÊM CƠ SỞ SÂN
  //
  // GET /owner-fields/create
  // =========================================================

  fastify.get(
    '/owner-fields/create',
    {
      preHandler: verifyRole('owner')
    },
    showCreateField
  );


  // =========================================================
  // OWNER - API DANH MỤC
  //
  // GET /api/owner/categories
  //
  // Category được lưu trực tiếp trong Yard:
  //
  // Yard.categoryId
  //
  // Đồng thời Category được dùng để xác định những
  // TypeYard mà owner có thể lựa chọn.
  // =========================================================

  fastify.get(
    '/api/owner/categories',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerCategories
  );

  fastify.get(
    '/api/owner/type-yards',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerTypeYards
  );

  fastify.get(
    '/api/owner/areas',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerAreas
  );

  fastify.post(
    '/api/owner-fields',
    {
      preHandler: verifyRole('owner')
    },
    createField
  );

  fastify.get(
    '/owner-fields/:id/edit',
    {
      preHandler: verifyRole('owner')
    },
    showEditField
  );

  fastify.put(
    '/api/owner-fields/:id',
    {
      preHandler: verifyRole('owner')
    },
    updateField
  );

  fastify.get(
    '/api/owner-fields',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerFieldsApi
  );


  // =========================================================
  // OWNER - API CHI TIẾT CƠ SỞ SÂN
  //
  // GET /api/owner-fields/:id
  //
  // Backend trả về:
  //
  // yard
  // category
  // area
  // subFields
  // typeYard của từng subField
  //
  // Dữ liệu SubField được lấy từ collection:
  //
  // sub_fields
  //
  // bằng:
  //
  // {
  //   yardId: yard._id
  // }
  //
  // =========================================================

  fastify.get(
    '/api/owner-fields/:id',
    {
      preHandler: verifyRole('owner')
    },
    getFieldDetail
  );


  // =========================================================
  // OWNER - BẬT / TẮT TRẠNG THÁI CƠ SỞ SÂN
  //
  // PATCH /api/owner-fields/:id/status
  //
  // Trạng thái Yard:
  //
  // active
  // inactive
  //
  // =========================================================

  fastify.patch(
    '/api/owner-fields/:id/status',
    {
      preHandler: verifyRole('owner')
    },
    toggleFieldStatus
  );


  // =========================================================
  // OWNER - XÓA CƠ SỞ SÂN
  //
  // DELETE /api/owner-fields/:id
  //
  // Khi xóa Yard:
  //
  // 1. Xóa ảnh của Yard.
  // 2. Xóa toàn bộ SubField có yardId tương ứng.
  // 3. Xóa Yard.
  //
  // Ví dụ:
  //
  // Yard:
  // SAN001
  //
  // SubField:
  // SF001 -> SAN001
  // SF002 -> SAN001
  // SF003 -> SAN001
  //
  // Khi xóa SAN001:
  //
  // SF001, SF002, SF003
  // cũng phải được xóa.
  //
  // =========================================================

  fastify.delete(
    '/api/owner-fields/:id',
    {
      preHandler: verifyRole('owner')
    },
    deleteField
  );
}


module.exports =
  ownerFieldsRoutes;