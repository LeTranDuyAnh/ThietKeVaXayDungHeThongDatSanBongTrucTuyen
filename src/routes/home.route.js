const homeController =
  require('../controllers/home.controller');
const prominentController =
  require('../controllers/prominent.controller');
const mapController =
  require('../controllers/map.controller');

const {
  verifyJWT
} = require('../middleware/auth.middleware');

async function homeRoutes(
  fastify,
  options
) {

  fastify.get(
    '/prominent',
    prominentController.getProminentPage
  );

  fastify.get(
    '/map',
    mapController.renderMapPage
  );

  fastify.get(
    '/',
    homeController.getHomePage
  );

  fastify.get(
    '/search',
    homeController.getSearchPage
  );

  fastify.get(
    '/api/yards',
    homeController.getYards
  );

  fastify.get(
    '/api/yards/:id',
    homeController.getYardById
  );

}

module.exports =
  homeRoutes;