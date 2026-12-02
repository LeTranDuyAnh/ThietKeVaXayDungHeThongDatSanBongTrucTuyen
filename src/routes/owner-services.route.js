const Yard = require('../models/yard.model');
const Service = require('../models/service.model');
const { verifyRole } = require('../middleware/auth.middleware');

const TAG = '[OWNER_SERVICES]';

function getOwnerId(request) {
  return String(
    request?.user?.id ??
    request?.user?.userId ??
    request?.user?._id ??
    request?.user?.ownerId ??
    ''
  ).trim();
}

async function ownerServicesRoutes(fastify) {
  // Trang quản lý dịch vụ của owner
  fastify.get(
    '/owner/services',
    { preHandler: verifyRole('owner') },
    async (request, reply) => {
      try {
        console.log(`${TAG} ===== GET /owner/services =====`);
        console.log(`${TAG} request.user:`, request.user);
        console.log(`${TAG} request.query:`, request.query);

        const ownerId = getOwnerId(request);
        console.log(`${TAG} ownerId =`, JSON.stringify(ownerId), '| typeof =', typeof ownerId);

        if (!ownerId) {
          console.log(`${TAG} ❌ Không lấy được ownerId từ request.user (kiểm tra token/middleware)`);
          return reply.code(401).send({
            success: false,
            message: 'Không xác định được chủ sân.'
          });
        }

        const yards = await Yard.find({ ownerId })
          .sort({ createdAt: -1 })
          .lean()
          .exec();

        console.log(`${TAG} Số sân tìm thấy với ownerId="${ownerId}":`, yards.length);
        console.log(
          `${TAG} Danh sách sân:`,
          yards.map((y) => ({ _id: y._id, name: y.name, ownerId: y.ownerId, typeOfOwnerId: typeof y.ownerId }))
        );

        if (yards.length === 0) {
          request.log.warn(
            { ownerId, user: request.user },
            'OWNER_SERVICES: Không tìm thấy sân nào cho ownerId này'
          );

          // Debug thêm: xem DB có sân nào không và ownerId của chúng là gì
          try {
            const totalYards = await Yard.countDocuments({}).exec();
            const sample = await Yard.find({}).limit(10).select('_id name ownerId').lean().exec();
            console.log(`${TAG} ⚠️ Không có sân khớp ownerId. Tổng số sân trong DB:`, totalYards);
            console.log(`${TAG} ⚠️ Mẫu ownerId trong DB (so sánh với ownerId ở trên):`, sample);
          } catch (dbgErr) {
            console.log(`${TAG} Lỗi khi truy vấn debug:`, dbgErr.message);
          }
        }

        const requestedYardId = String(request.query?.yardId || '').trim();
        const hasRequestedYard = yards.some(
          (y) => String(y._id) === requestedYardId
        );

        const selectedYardId = hasRequestedYard
          ? requestedYardId
          : (yards[0] ? String(yards[0]._id) : '');

        console.log(`${TAG} requestedYardId =`, JSON.stringify(requestedYardId));
        console.log(`${TAG} hasRequestedYard =`, hasRequestedYard);
        console.log(`${TAG} selectedYardId =`, JSON.stringify(selectedYardId));

        const services = selectedYardId
          ? await Service.find({ yardId: selectedYardId })
              .sort({ createdAt: -1 })
              .lean()
              .exec()
          : [];

        console.log(`${TAG} Số dịch vụ của sân đã chọn:`, services.length);

        console.log(`${TAG} Render owner-services.pug với:`, {
          yardsCount: yards.length,
          selectedYardId,
          servicesCount: services.length
        });

        return reply.view('owner-services.pug', {
          user: request.user,
          activePage: 'dich-vu',
          title: 'Quản lý dịch vụ - SportHub',
          yards,
          selectedYardId,
          services
        });
      } catch (error) {
        console.error(`${TAG} ❌ Lỗi tải trang quản lý dịch vụ:`, error);
        request.log.error({ err: error }, 'Lỗi tải trang quản lý dịch vụ');
        return reply.code(500).send({
          success: false,
          message: 'Không thể tải trang quản lý dịch vụ'
        });
      }
    }
  );

  // API tạo dịch vụ mới cho sân
  fastify.post(
    '/api/owner/yards/:yardId/services',
    { preHandler: verifyRole('owner') },
    async (request, reply) => {
      try {
        const ownerId = getOwnerId(request);
        const yardId = String(request.params?.yardId || '').trim();

        console.log(`${TAG} ===== POST /api/owner/yards/:yardId/services =====`);
        console.log(`${TAG} ownerId =`, JSON.stringify(ownerId), '| yardId =', JSON.stringify(yardId));
        console.log(`${TAG} body:`, request.body);

        if (!ownerId) {
          console.log(`${TAG} ❌ Không lấy được ownerId`);
          return reply.code(401).send({
            success: false,
            message: 'Không xác định được chủ sân.'
          });
        }

        const yard = await Yard.findOne({ _id: yardId, ownerId })
          .lean()
          .exec();

        console.log(`${TAG} Yard.findOne kết quả:`, yard ? { _id: yard._id, name: yard.name } : null);

        if (!yard) {
          return reply.code(404).send({
            success: false,
            message: 'Không tìm thấy sân thuộc quyền quản lý'
          });
        }

        const name = String(request.body?.name || '').trim();
        const unit = String(request.body?.unit || 'lượt').trim() || 'lượt';
        const price = Number(request.body?.price);
        const description = String(request.body?.description || '').trim();
        const status = request.body?.status === 'inactive' ? 'inactive' : 'active';

        if (!name) {
          return reply.code(400).send({
            success: false,
            message: 'Tên dịch vụ là bắt buộc'
          });
        }

        if (!Number.isFinite(price) || price < 0) {
          return reply.code(400).send({
            success: false,
            message: 'Đơn giá không hợp lệ'
          });
        }

        const created = await Service.create({
          yardId: String(yard._id),
          name,
          unit,
          price,
          description,
          status
        });

        console.log(`${TAG} ✅ Đã tạo dịch vụ:`, created._id);

        return reply.code(201).send({
          success: true,
          message: 'Thêm dịch vụ thành công',
          data: created
        });
      } catch (error) {
        console.error(`${TAG} ❌ Lỗi tạo dịch vụ:`, error);
        request.log.error({ err: error }, 'Lỗi tạo dịch vụ');
        return reply.code(400).send({
          success: false,
          message: error.message || 'Không thể thêm dịch vụ'
        });
      }
    }
  );

  // API cập nhật dịch vụ
  fastify.patch(
    '/api/owner/services/:serviceId',
    { preHandler: verifyRole('owner') },
    async (request, reply) => {
      try {
        const ownerId = getOwnerId(request);
        const serviceId = String(request.params?.serviceId || '').trim().toUpperCase();

        console.log(`${TAG} ===== PATCH /api/owner/services/:serviceId =====`);
        console.log(`${TAG} ownerId =`, JSON.stringify(ownerId), '| serviceId =', JSON.stringify(serviceId));
        console.log(`${TAG} body:`, request.body);

        if (!ownerId) {
          console.log(`${TAG} ❌ Không lấy được ownerId`);
          return reply.code(401).send({
            success: false,
            message: 'Không xác định được chủ sân.'
          });
        }

        const service = await Service.findById(serviceId).exec();
        console.log(`${TAG} Service.findById:`, service ? { _id: service._id, yardId: service.yardId } : null);

        if (!service) {
          return reply.code(404).send({
            success: false,
            message: 'Không tìm thấy dịch vụ'
          });
        }

        const yard = await Yard.findOne({ _id: service.yardId, ownerId })
          .lean()
          .exec();

        console.log(`${TAG} Yard của dịch vụ thuộc owner:`, yard ? yard._id : null);

        if (!yard) {
          return reply.code(403).send({
            success: false,
            message: 'Bạn không có quyền chỉnh sửa dịch vụ của sân này'
          });
        }

        if (request.body?.name !== undefined) {
          const name = String(request.body.name || '').trim();
          if (!name) {
            return reply.code(400).send({
              success: false,
              message: 'Tên dịch vụ không được để trống'
            });
          }
          service.name = name;
        }

        if (request.body?.unit !== undefined) {
          service.unit = String(request.body.unit || 'lượt').trim() || 'lượt';
        }

        if (request.body?.price !== undefined) {
          const price = Number(request.body.price);
          if (!Number.isFinite(price) || price < 0) {
            return reply.code(400).send({
              success: false,
              message: 'Đơn giá không hợp lệ'
            });
          }
          service.price = price;
        }

        if (request.body?.description !== undefined) {
          service.description = String(request.body.description || '').trim();
        }

        if (request.body?.status !== undefined) {
          service.status = request.body.status === 'inactive' ? 'inactive' : 'active';
        }

        await service.save();
        console.log(`${TAG} ✅ Đã cập nhật dịch vụ:`, service._id);

        return reply.send({
          success: true,
          message: 'Cập nhật dịch vụ thành công',
          data: service
        });
      } catch (error) {
        console.error(`${TAG} ❌ Lỗi cập nhật dịch vụ:`, error);
        request.log.error({ err: error }, 'Lỗi cập nhật dịch vụ');
        return reply.code(400).send({
          success: false,
          message: error.message || 'Không thể cập nhật dịch vụ'
        });
      }
    }
  );

  // API xóa dịch vụ
  fastify.delete(
    '/api/owner/services/:serviceId',
    { preHandler: verifyRole('owner') },
    async (request, reply) => {
      try {
        const ownerId = getOwnerId(request);
        const serviceId = String(request.params?.serviceId || '').trim().toUpperCase();

        console.log(`${TAG} ===== DELETE /api/owner/services/:serviceId =====`);
        console.log(`${TAG} ownerId =`, JSON.stringify(ownerId), '| serviceId =', JSON.stringify(serviceId));

        if (!ownerId) {
          console.log(`${TAG} ❌ Không lấy được ownerId`);
          return reply.code(401).send({
            success: false,
            message: 'Không xác định được chủ sân.'
          });
        }

        const service = await Service.findById(serviceId).exec();
        console.log(`${TAG} Service.findById:`, service ? { _id: service._id, yardId: service.yardId } : null);

        if (!service) {
          return reply.code(404).send({
            success: false,
            message: 'Không tìm thấy dịch vụ'
          });
        }

        const yard = await Yard.findOne({ _id: service.yardId, ownerId })
          .lean()
          .exec();

        console.log(`${TAG} Yard của dịch vụ thuộc owner:`, yard ? yard._id : null);

        if (!yard) {
          return reply.code(403).send({
            success: false,
            message: 'Bạn không có quyền xóa dịch vụ của sân này'
          });
        }

        await Service.deleteOne({ _id: serviceId }).exec();
        console.log(`${TAG} ✅ Đã xóa dịch vụ:`, serviceId);

        return reply.send({
          success: true,
          message: 'Xóa dịch vụ thành công'
        });
      } catch (error) {
        console.error(`${TAG} ❌ Lỗi xóa dịch vụ:`, error);
        request.log.error({ err: error }, 'Lỗi xóa dịch vụ');
        return reply.code(500).send({
          success: false,
          message: 'Không thể xóa dịch vụ'
        });
      }
    }
  );
}

module.exports = ownerServicesRoutes;