const categoryController =
  require('../controllers/admin-category.controller');

const {
  verifyRole
} = require('../middleware/auth.middleware');

async function adminCategoryRoutes(fastify) {

  // Trang quản lý danh mục
  fastify.get(
    '/admin/catalogs',
    {
      preHandler:
        verifyRole('admin')
    },
    categoryController.getCategories
  );

  // Danh sách danh mục
  fastify.get(
    '/api/admin/catalogs',
    {
      preHandler:
        verifyRole('admin')
    },
    categoryController.getCategoriesApi
  );

  // Chi tiết danh mục
  fastify.get(
    '/api/admin/catalogs/:id',
    {
      preHandler:
        verifyRole('admin')
    },
    categoryController.showCategoryDetail
  );

  // Thêm danh mục
  fastify.post(
    '/api/admin/catalogs',
    {
      preHandler:
        verifyRole('admin')
    },
    categoryController.createCategory
  );

  // Sửa danh mục
  fastify.put(
    '/api/admin/catalogs/:id',
    {
      preHandler:
        verifyRole('admin')
    },
    categoryController.updateCategory
  );

  // Đổi trạng thái
  fastify.patch(
    '/api/admin/catalogs/:id/status',
    {
      preHandler:
        verifyRole('admin')
    },
    categoryController.updateCategoryStatus
  );

  // Xóa danh mục
  fastify.delete(
    '/api/admin/catalogs/:id',
    {
      preHandler:
        verifyRole('admin')
    },
    categoryController.deleteCategory
  );
}

module.exports =
  adminCategoryRoutes;