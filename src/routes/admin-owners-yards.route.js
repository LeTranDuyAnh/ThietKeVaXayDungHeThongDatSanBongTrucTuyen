const {
  getAllYards,
  getAllYardsApi
} = require('../controllers/admin-owners-yards.controller');

const {
  verifyRole
} = require('../middleware/auth.middleware');


async function adminOwnersYardsRoutes(
  fastify,
  options
) {

  fastify.get(
    '/admin/yards',
    {
      preHandler:
        verifyRole('admin')
    },
    getAllYards
  );

  fastify.get(
    '/api/admin/yards',
    {
      preHandler:
        verifyRole('admin')
    },
    getAllYardsApi
  );

}

module.exports =
  adminOwnersYardsRoutes;