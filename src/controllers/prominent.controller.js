const Yard = require('../models/yard.model');
const Review = require('../models/review.model');
const Area = require('../models/area.model');

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatAreaLabel(area) {
  if (!area) return '';
  const parts = [
    String(area.city || '').trim(),
    String(area.ward || '').trim(),
    String(area.group || '').trim()
  ].filter(Boolean);
  return parts.join(' • ');
}

async function getProminentPage(request, reply) {
  try {
    const selectedCity = String(
      request.query?.city || request.query?.location || ''
    ).trim();
    const selectedWard = String(request.query?.ward || '').trim();
    const selectedGroup = String(request.query?.group || '').trim();

    const areas = await Area.find({})
      .sort({ city: 1, ward: 1, group: 1 })
      .lean();

    const areaById = new Map(
      areas.map((a) => [String(a._id), a])
    );

    const cities = [
      ...new Set(
        areas
          .map((a) => String(a.city || '').trim())
          .filter(Boolean)
      )
    ];

    const wards = [
      ...new Set(
        areas
          .filter((a) => !selectedCity || String(a.city || '').trim() === selectedCity)
          .map((a) => String(a.ward || '').trim())
          .filter(Boolean)
      )
    ];

    const groups = [
      ...new Set(
        areas
          .filter((a) => {
            const matchCity = !selectedCity || String(a.city || '').trim() === selectedCity;
            const matchWard = !selectedWard || String(a.ward || '').trim() === selectedWard;
            return matchCity && matchWard;
          })
          .map((a) => String(a.group || '').trim())
          .filter(Boolean)
      )
    ];

    const yardMatch = { status: 'active' };
    const hasLocationFilter = Boolean(selectedCity || selectedWard || selectedGroup);

    if (hasLocationFilter) {
      const areaQuery = {};
      if (selectedCity) areaQuery.city = selectedCity;
      if (selectedWard) areaQuery.ward = selectedWard;
      if (selectedGroup) areaQuery.group = selectedGroup;

      const matchedAreas = await Area.find(areaQuery).select('_id').lean();
      const matchedAreaIds = matchedAreas.map((a) => String(a._id));

      if (matchedAreaIds.length > 0) {
        yardMatch.areaId = { $in: matchedAreaIds };
      } else {
        const extraConditions = [];
        if (selectedWard) {
          extraConditions.push({
            location: { $regex: escapeRegex(selectedWard), $options: 'i' }
          });
        }
        if (selectedGroup) {
          extraConditions.push({
            location: { $regex: escapeRegex(selectedGroup), $options: 'i' }
          });
        }
        if (extraConditions.length > 0) {
          yardMatch.$and = extraConditions;
        } else {
          yardMatch.areaId = { $in: [] };
        }
      }
    }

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

    const statsByYard = new Map(
      reviewStats.map((item) => [String(item._id), item])
    );

    const venues = yards
      .map((yard) => {
        const stats = statsByYard.get(String(yard._id));
        const areaDoc = areaById.get(String(yard.areaId || '')) || null;
        return {
          ...yard,
          area: areaDoc,
          areaLabel: formatAreaLabel(areaDoc),
          rating: stats?.averageRating ?? Number(yard.rating || 0),
          reviewCount: stats?.reviewCount ?? Number(yard.reviewCount || 0)
        };
      })
      .sort((a, b) => {
        const aScore = a.reviewCount ? a.rating * Math.log1p(a.reviewCount) : a.rating;
        const bScore = b.reviewCount ? b.rating * Math.log1p(b.reviewCount) : b.rating;
        return bScore - aScore || b.rating - a.rating || b.reviewCount - a.reviewCount;
      });

    return reply.view('prominent.pug', {
      title: 'Sân nổi bật - SportHub',
      activePage: 'prominent',
      venues,
      areas,
      cities,
      wards,
      groups,
      selectedCity,
      selectedWard,
      selectedGroup,
      selectedArea: selectedCity
    });
  } catch (error) {
    request.log.error({ err: error }, 'GET PROMINENT PAGE ERROR');
    return reply.code(500).view('prominent.pug', {
      title: 'Sân nổi bật - SportHub',
      activePage: 'prominent',
      venues: [],
      areas: [],
      cities: [],
      wards: [],
      groups: [],
      selectedCity: '',
      selectedWard: '',
      selectedGroup: '',
      selectedArea: '',
      loadError: true
    });
  }
}

module.exports = { getProminentPage };