const User = require('../models/user.model');
const Yard = require('../models/yard.model');
const Area = require('../models/area.model');

async function getAdminStats(req, reply) {
  try {
    const [totalOwners, totalAdmins, totalYards, totalAreas] =
      await Promise.all([
        User.countDocuments({ role: 'owner' }),
        User.countDocuments({ role: 'admin' }),
        Yard.countDocuments(),
        Area.countDocuments()
      ]);

    return reply.code(200).send({
      totalOwners,
      totalAdmins,
      totalYards,
      totalAreas
    });
  } catch (err) {
    console.error('Error fetching admin stats:', err);
    return reply.code(500).send({ error: 'Unable to fetch stats' });
  }
}

module.exports = { getAdminStats };