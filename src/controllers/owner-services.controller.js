const Service = require('../models/service.model');
const Yard = require('../models/yard.model');

const TAG = '[OWNER_SERVICES]';

function safeStr(val, fallback = '') {
  return val === undefined || val === null ? fallback : String(val).trim();
}

function getOwnerId(request) {
  const src = request?.user || request?.auth || {};

  // Log tất cả các trường ứng viên để thấy trường nào mới là ownerId thật
  console.log(`${TAG} getOwnerId - các trường trong request.user:`, {
    id: src.id,
    userId: src.userId,
    _id: src._id,
    ownerId: src.ownerId
  });

  return safeStr(src.id ?? src.userId ?? src._id ?? src.ownerId);
}

async function verifyYardOwnership(ownerId, yardId) {
  if (!ownerId || !yardId) return null;
  return Yard.findOne({ _id: yardId, ownerId }).lean().exec();
}

async function renderOwnerServicesPage(request, reply) {
  console.log(`${TAG} ===== renderOwnerServicesPage =====`);
  console.log(`${TAG} request.user (đầy đủ):`, request.user);
  console.log(`${TAG} request.query:`, request.query);

  const ownerId = getOwnerId(request);
  console.log(`${TAG} ownerId được dùng để tìm sân =`, JSON.stringify(ownerId));

  if (!ownerId) {
    console.log(`${TAG} ❌ ownerId rỗng`);
    return reply.code(401).send({ success: false, message: 'Không xác định được chủ sân.' });
  }

  const yards = await Yard.find({ ownerId }).select('_id name').sort({ createdAt: -1 }).lean().exec();
  console.log(`${TAG} Số sân tìm thấy:`, yards.length);

  if (yards.length === 0) {
    const total = await Yard.countDocuments({}).exec();
    const sample = await Yard.find({}).limit(5).lean().exec();
    console.log(`${TAG} ⚠️ Không có sân khớp. Tổng số sân trong DB:`, total);
    console.log(
      `${TAG} ⚠️ ownerId của các sân trong DB (so với ownerId ở trên):`,
      sample.map((y) => ({ _id: y._id, name: y.name, ownerId: y.ownerId }))
    );
  }

  const requestedYardId = safeStr(request.query?.yardId);
  const hasRequestedYard = yards.some((y) => safeStr(y._id) === requestedYardId);
  const selectedYardId = hasRequestedYard
    ? requestedYardId
    : safeStr(yards[0]?._id);

  const services = selectedYardId
    ? await Service.find({ yardId: selectedYardId }).sort({ createdAt: -1 }).lean().exec()
    : [];

  console.log(`${TAG} selectedYardId =`, JSON.stringify(selectedYardId), '| số dịch vụ =', services.length);

  return reply.view('owner-services.pug', {
    title: 'Quản lý dịch vụ đi kèm - SportHub',
    activePage: 'dich-vu',
    user: request.user,
    yards,
    selectedYardId,
    services
  });
}

async function getYardServices(request, reply) {
  try {
    const ownerId = getOwnerId(request);
    const yardId = safeStr(request.params?.yardId);
    const yard = await verifyYardOwnership(ownerId, yardId);

    if (!yard) {
      return reply.code(403).send({ success: false, message: 'Không có quyền truy cập sân này.' });
    }

    const services = await Service.find({ yardId }).sort({ createdAt: -1 }).lean().exec();
    return reply.send({ success: true, data: services });
  } catch (err) {
    console.error(`${TAG} ❌ getYardServices:`, err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

async function createYardService(request, reply) {
  try {
    const ownerId = getOwnerId(request);
    const yardId = safeStr(request.params?.yardId);
    const yard = await verifyYardOwnership(ownerId, yardId);

    if (!yard) {
      return reply.code(403).send({ success: false, message: 'Không có quyền thêm dịch vụ cho sân này.' });
    }

    const { name, unit, price, description, status } = request.body || {};
    const cleanName = safeStr(name);
    const cleanPrice = Number(price);

    if (!cleanName) {
      return reply.code(400).send({ success: false, message: 'Tên dịch vụ không được để trống.' });
    }
    if (!Number.isFinite(cleanPrice) || cleanPrice < 0) {
      return reply.code(400).send({ success: false, message: 'Đơn giá không hợp lệ.' });
    }

    const service = await Service.create({
      yardId,
      name: cleanName,
      unit: safeStr(unit, 'lượt') || 'lượt',
      price: Math.round(cleanPrice),
      description: safeStr(description),
      status: status === 'inactive' ? 'inactive' : 'active'
    });

    return reply.code(201).send({
      success: true,
      message: 'Thêm dịch vụ thành công.',
      data: service
    });
  } catch (err) {
    console.error(`${TAG} ❌ createYardService:`, err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

async function updateYardService(request, reply) {
  try {
    const ownerId = getOwnerId(request);
    const serviceId = safeStr(request.params?.serviceId).toUpperCase();

    const service = await Service.findById(serviceId).exec();
    if (!service) {
      return reply.code(404).send({ success: false, message: 'Không tìm thấy dịch vụ.' });
    }

    const yard = await verifyYardOwnership(ownerId, service.yardId);
    if (!yard) {
      return reply.code(403).send({ success: false, message: 'Không có quyền sửa dịch vụ này.' });
    }

    const { name, unit, price, description, status } = request.body || {};
    if (name !== undefined) {
      const cleanName = safeStr(name);
      if (!cleanName) {
        return reply.code(400).send({ success: false, message: 'Tên dịch vụ không được để trống.' });
      }
      service.name = cleanName;
    }
    if (unit !== undefined) service.unit = safeStr(unit, 'lượt') || 'lượt';
    if (price !== undefined) {
      const numPrice = Number(price);
      if (!Number.isFinite(numPrice) || numPrice < 0) {
        return reply.code(400).send({ success: false, message: 'Đơn giá không hợp lệ.' });
      }
      service.price = Math.round(numPrice);
    }
    if (description !== undefined) service.description = safeStr(description);
    if (status === 'active' || status === 'inactive') service.status = status;

    await service.save();
    return reply.send({ success: true, message: 'Cập nhật dịch vụ thành công.', data: service });
  } catch (err) {
    console.error(`${TAG} ❌ updateYardService:`, err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

async function deleteYardService(request, reply) {
  try {
    const ownerId = getOwnerId(request);
    const serviceId = safeStr(request.params?.serviceId).toUpperCase();

    const service = await Service.findById(serviceId).exec();
    if (!service) {
      return reply.code(404).send({ success: false, message: 'Không tìm thấy dịch vụ.' });
    }

    const yard = await verifyYardOwnership(ownerId, service.yardId);
    if (!yard) {
      return reply.code(403).send({ success: false, message: 'Không có quyền xóa dịch vụ này.' });
    }

    await Service.deleteOne({ _id: serviceId }).exec();
    return reply.send({ success: true, message: 'Đã xóa dịch vụ.' });
  } catch (err) {
    console.error(`${TAG} ❌ deleteYardService:`, err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

module.exports = {
  renderOwnerServicesPage,
  getYardServices,
  createYardService,
  updateYardService,
  deleteYardService
};