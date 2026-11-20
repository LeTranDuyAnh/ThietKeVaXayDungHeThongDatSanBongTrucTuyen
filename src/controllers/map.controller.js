const Yard = require('../models/yard.model');
const Area = require('../models/area.model');

async function renderMapPage(request, reply) {
  try {
    const selectedArea = String(request.query?.location || '').trim();
    const filter = { status: 'active' };
    if (selectedArea) filter.areaId = selectedArea;

    const [venues, areas] = await Promise.all([
      Yard.find(filter)
        .select('_id name location image areaId categoryId rating reviewCount priceMorning priceEvening')
        .sort({ name: 1 })
        .limit(100)
        .lean(),
      Area.find({}).sort({ city: 1 }).lean()
    ]);

    return reply.view('map.pug', {
      title: 'Bản đồ sân thể thao - SportHub',
      activePage: 'map',
      venues,
      areas,
      selectedArea
    });
  } catch (error) {
    request.log.error({ err: error }, 'RENDER VENUE MAP ERROR');
    return reply.code(500).send('Không thể tải bản đồ sân lúc này.');
  }
}

module.exports = { renderMapPage };