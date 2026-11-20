const User = require('../models/user.model');
const Yard = require('../models/yard.model');

function getUserId(request) {
  return request.user?.userId || request.user?.id || request.user?._id;
}

async function getFavorites(request, reply) {
  try {
    const user = await User.findById(getUserId(request))
      .select('favoriteYards')
      .lean();
    return reply.send({
      success: true,
      favoriteYards: (user?.favoriteYards || []).map(String)
    });
  } catch (error) {
    request.log.error(error, '[FAVORITES] Failed to load favorites');
    return reply.code(500).send({
      success: false,
      error: 'Không thể tải danh sách yêu thích.'
    });
  }
}

async function saveFavorites(request, reply) {
  try {
    const rawIds = request.body?.favoriteYards;
    if (!Array.isArray(rawIds)) {
      return reply.code(400).send({
        success: false,
        error: 'Danh sách sân yêu thích không hợp lệ.'
      });
    }

    const ids = [...new Set(rawIds
      .filter(id => typeof id === 'string' || typeof id === 'number')
      .map(id => String(id).trim())
      .filter(Boolean))];

    // Only store IDs that belong to existing yards.
    const existing = await Yard.find({ _id: { $in: ids } })
      .select('_id')
      .lean();
    const validIds = existing.map(yard => String(yard._id));

    await User.updateOne(
      { _id: getUserId(request) },
      { $set: { favoriteYards: validIds, updatedAt: new Date() } }
    );

    return reply.send({ success: true, favoriteYards: validIds });
  } catch (error) {
    request.log.error(error, '[FAVORITES] Failed to save favorites');
    return reply.code(500).send({
      success: false,
      error: 'Không thể lưu danh sách yêu thích.'
    });
  }
}

module.exports = { getFavorites, saveFavorites };