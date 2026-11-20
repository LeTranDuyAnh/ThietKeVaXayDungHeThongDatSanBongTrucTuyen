const typeYardController = require(
  '../controllers/admin-type-yards.controller.js'
);

const {
  verifyRole
} = require('../middleware/auth.middleware.js');


async function adminTypeYardsRoutes(fastify) {


  fastify.get(
    '/admin/type-yards',
    {
      preHandler: verifyRole('admin')
    },
    typeYardController.getTypeYards
  );

  fastify.get(
    '/api/admin/type-yards',
    {
      preHandler: verifyRole('admin')
    },
    typeYardController.getTypeYardsApi
  );


  /* =====================================================
     API - DETAIL
  ===================================================== */

  fastify.get(
    '/api/admin/type-yards/:id',
    {
      preHandler: verifyRole('admin')
    },
    typeYardController.showTypeYardDetail
  );


  /* =====================================================
     API - CREATE
  ===================================================== */

  fastify.post(
    '/api/admin/type-yards',
    {
      preHandler: verifyRole('admin')
    },
    typeYardController.createTypeYard
  );


  /* =====================================================
     API - UPDATE
  ===================================================== */

  fastify.put(
    '/api/admin/type-yards/:id',
    {
      preHandler: verifyRole('admin')
    },
    typeYardController.updateTypeYard
  );


  /* =====================================================
     API - STATUS
  ===================================================== */

  fastify.patch(
    '/api/admin/type-yards/:id/status',
    {
      preHandler: verifyRole('admin')
    },
    typeYardController.updateTypeYardStatus
  );


  /* =====================================================
     API - DELETE
  ===================================================== */

  fastify.delete(
    '/api/admin/type-yards/:id',
    {
      preHandler: verifyRole('admin')
    },
    typeYardController.deleteTypeYard
  );
}


module.exports = adminTypeYardsRoutes;