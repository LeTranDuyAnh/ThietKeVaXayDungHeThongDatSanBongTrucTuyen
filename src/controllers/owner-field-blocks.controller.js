const Yard = require('../models/yard.model');
const SubField = require('../models/sub-fields.model');
const Booking = require('../models/booking.model');
const BookingSlotLock = require('../models/booking-slot-lock.model');
const FieldBlock = require('../models/field-block.model');

const ownerIdOf = req => String(req.user?.userId || req.user?._id || req.user?.id || req.user?.sub || '').trim();
const validDate = value => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(value || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return d.getUTCDate() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCFullYear() === +m[3];
};

async function ownedSubField(req) {
  const ownerId = ownerIdOf(req);
  const yard = await Yard.findOne({ _id: String(req.params.yardId || req.body?.yardId || ''), ownerId }).lean();
  if (!yard) return null;
  const subField = await SubField.findOne({ _id: String(req.params.subFieldId || req.body?.subFieldId || ''), yardId: yard._id }).lean();
  return subField ? { ownerId, yard, subField } : null;
}

async function getBlocks(req, reply) {
  try {
    const owned = await ownedSubField(req);
    if (!owned) return reply.code(404).send({ success: false, message: 'Không tìm thấy sân hoặc bạn không có quyền.' });
    const date = String(req.query?.date || '');
    const query = { yardId: owned.yard._id, subFieldId: owned.subField._id, ownerId: owned.ownerId };
    if (date) {
      if (!validDate(date)) return reply.code(400).send({ success: false, message: 'Ngày phải có định dạng DD/MM/YYYY.' });
      query.date = date;
    }
    const blocks = await FieldBlock.find(query).sort({ date: 1, slot: 1 }).lean();
    return reply.send({ success: true, data: blocks });
  } catch (error) {
    req.log.error(error);
    return reply.code(500).send({ success: false, message: 'Không thể tải danh sách khung giờ khóa.' });
  }
}

async function createBlocks(req, reply) {
  try {
    const owned = await ownedSubField(req);
    if (!owned) return reply.code(404).send({ success: false, message: 'Không tìm thấy sân hoặc bạn không có quyền.' });
    const { date, slots, reason } = req.body || {};
    const cleanReason = String(reason || '').trim();
    if (!validDate(date) || !Array.isArray(slots) || !slots.length || slots.length > 48 || !cleanReason || cleanReason.length > 200 || slots.some(s => !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s)))) {
      return reply.code(400).send({ success: false, message: 'Ngày, lý do hoặc danh sách khung giờ không hợp lệ.' });
    }
    const uniqueSlots = [...new Set(slots.map(String))];
    const bookings = await Booking.find({ yard: owned.yard._id, subFieldId: owned.subField._id, date, slots: { $in: uniqueSlots }, status: { $in: ['holding', 'pending_payment', 'paid'] } }).select('slots status expiresAt').lean();
    const now = new Date();
    const booked = new Set(bookings.filter(b => b.status !== 'holding' || !b.expiresAt || new Date(b.expiresAt) > now).flatMap(b => b.slots || []));
    const activeLocks = await BookingSlotLock.find({ yard: owned.yard._id, subFieldId: owned.subField._id, date, slot: { $in: uniqueSlots }, $or: [{ isPermanent: true }, { expiresAt: { $gt: now } }] }).select('slot').lean();
    activeLocks.forEach(lock => booked.add(lock.slot));
    const conflicts = uniqueSlots.filter(s => booked.has(s));
    if (conflicts.length) return reply.code(409).send({ success: false, message: `Không thể khóa vì đã có đơn đặt: ${conflicts.join(', ')}`, conflicts });
    const docs = uniqueSlots.map(slot => ({ yardId: owned.yard._id, subFieldId: owned.subField._id, date, slot, reason: cleanReason, ownerId: owned.ownerId }));
    await FieldBlock.insertMany(docs, { ordered: false });
    return reply.code(201).send({ success: true, message: 'Đã khóa khung giờ.', data: docs });
  } catch (error) {
    if (error.code === 11000) return reply.code(409).send({ success: false, message: 'Một hoặc nhiều khung giờ đã được khóa trước đó.' });
    req.log.error(error);
    return reply.code(500).send({ success: false, message: 'Không thể khóa khung giờ.' });
  }
}

async function deleteBlock(req, reply) {
  try {
    const owned = await ownedSubField(req);
    if (!owned) return reply.code(404).send({ success: false, message: 'Không tìm thấy sân hoặc bạn không có quyền.' });
    const result = await FieldBlock.deleteOne({ _id: req.params.blockId, yardId: owned.yard._id, subFieldId: owned.subField._id, ownerId: owned.ownerId });
    if (!result.deletedCount) return reply.code(404).send({ success: false, message: 'Không tìm thấy khung giờ đã khóa.' });
    return reply.send({ success: true, message: 'Đã mở khóa khung giờ.' });
  } catch (error) {
    req.log.error(error);
    return reply.code(500).send({ success: false, message: 'Không thể mở khóa khung giờ.' });
  }
}

async function renderPage(req, reply) {
  try {
    const ownerId = ownerIdOf(req);
    const yards = await Yard.find({ ownerId }).select('_id name openingTime closingTime').sort({ name: 1 }).lean();
    const subFields = await SubField.find({ yardId: { $in: yards.map(y => y._id) } }).select('_id yardId name').sort({ name: 1 }).lean();
    return reply.view('owner-field-blocks.pug', { activePage: 'field-blocks', yards, subFields });
  } catch (error) {
    req.log.error(error);
    return reply.code(500).send('Không thể tải trang khóa khung giờ.');
  }
}

module.exports = { getBlocks, createBlocks, deleteBlock, renderPage };