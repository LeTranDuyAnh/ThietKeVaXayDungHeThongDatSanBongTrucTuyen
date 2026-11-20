const Yard = require('../models/yard.model');
const Review = require('../models/review.model');
const Area = require('../models/area.model');

async function getProminentPage(request, reply) {
  try {
    const selectedArea = String(request.query?.location || '').trim();
    const areas = await Area.find({}).sort({ city: 1 }).lean();

    const yardMatch = { status: 'active' };
    if (selectedArea) yardMatch.areaId = selectedArea;

    const yards = await Yard.find(yardMatch)
      .select('_id name location image subImages priceMorning priceEvening rating reviewCount areaId categoryId')
      .lean();
    const ids = yards.map((yard) => yard._id);
    const reviewStats = ids.length
      ? await Review.aggregate([
        { $match: { yardId: { $in: ids }, status: 'visible' } },
        {
          $group: {
            _id: '$yardId',
            averageRating: { $avg: '$rating' },
            reviewCount: { $sum: 1 }
          }
        }
      ])
      : [];
    const statsByYard = new Map(reviewStats.map((item) => [String(item._id), item]));

    const venues = yards
      .map((yard) => {
        const stats = statsByYard.get(String(yard._id));
        return {
          ...yard,
          rating: stats?.averageRating ?? Number(yard.rating || 0),
          reviewCount: stats?.reviewCount ?? Number(yard.reviewCount || 0)
        };
      })
      .sort((a, b) => {
        // Prefer well-reviewed venues, then stronger ratings, then review volume.
        const aScore = a.reviewCount ? a.rating * Math.log1p(a.reviewCount) : a.rating;
        const bScore = b.reviewCount ? b.rating * Math.log1p(b.reviewCount) : b.rating;
        return bScore - aScore || b.rating - a.rating || b.reviewCount - a.reviewCount;
      });

    return reply.view('prominent.pug', {
      title: 'Sân nổi bật - SportHub',
      activePage: 'prominent',
      venues,
      areas,
      selectedArea
    });
  } catch (error) {
    request.log.error({ err: error }, 'GET PROMINENT PAGE ERROR');
    return reply.code(500).view('prominent.pug', {
      title: 'Sân nổi bật - SportHub',
      activePage: 'prominent',
      venues: [],
      areas: [],
      selectedArea: '',
      loadError: true
    });
  }
}

module.exports = { getProminentPage };