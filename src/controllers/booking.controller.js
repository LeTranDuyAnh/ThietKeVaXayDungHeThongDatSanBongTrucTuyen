const Yard = require('../models/yard.model');
const Area = require('../models/area.model');
const SubField = require('../models/sub-fields.model');
const TypeYard = require('../models/type-yards.model');
const Category = require('../models/category.model');
const Service = require('../models/service.model');
const Booking = require('../models/booking.model');
const BookingSlotLock = require('../models/booking-slot-lock.model');
const FieldBlock = require('../models/field-block.model');
const bookingLockService = require('../service/booking-lock.service');

// ============================================================
// BOOKING STATUS
// ============================================================

const BOOKING_STATUS = {
  HOLDING: 'holding',
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  CANCELLED: 'cancelled'
};

// ============================================================
// HELPER
// ============================================================

function getUserId(request) {
  return String(
    request.user?.userId ||
    request.user?._id ||
    request.user?.id ||
    request.user?.sub ||
    ''
  ).trim();
}

function normalizeId(value) {
  if (value === null || value === undefined) {
    return '';
  }

  if (
    typeof value === 'object' &&
    value !== null &&
    value._id !== undefined
  ) {
    return String(value._id).trim();
  }

  return String(value).trim();
}

function sameId(a, b) {
  return normalizeId(a) === normalizeId(b);
}

function toMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.round(num);
}

// ============================================================
// BOOKING CODE
// ============================================================

/**
- bookingCode công khai:
- BKC + 5 chữ số
 *
- Ví dụ:
- BKC12345
- BKC63947
 */
function normalizeBookingCode(value) {
  return String(value || '')
    .trim()
    .toUpperCase();
}

function isValidBookingCode(value) {
  return /^BKC\d{5}$/.test(
    normalizeBookingCode(value)
  );
}

function isValidBookingId(value) {
  const normalized = String(value || '')
    .trim()
    .toUpperCase();

  return /^BK\d{3,}$/.test(normalized);
}

// ============================================================
// DATE - DD/MM/YYYY
// ============================================================

function isDateFormatDMY(value) {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(
    String(value || '').trim()
  );
}

function isValidDateDMY(value) {
  if (
    !value ||
    typeof value !== 'string'
  ) {
    return false;
  }

  const dateString = value.trim();

  if (!isDateFormatDMY(dateString)) {
    return false;
  }

  const parts = dateString.split('/');

  if (parts.length !== 3) {
    return false;
  }

  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const year = Number(parts[2]);

  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year)
  ) {
    return false;
  }

  if (
    year < 1900 ||
    year > 2100
  ) {
    return false;
  }

  if (
    month < 1 ||
    month > 12
  ) {
    return false;
  }

  if (
    day < 1 ||
    day > 31
  ) {
    return false;
  }

  const date = new Date(
    Date.UTC(
      year,
      month - 1,
      day
    )
  );

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function normalizeBookingDate(value) {
  const date = String(value || '').trim();

  if (!date) {
    return null;
  }

  if (!isValidDateDMY(date)) {
    return null;
  }

  return date;
}

// ============================================================
// SLOT
// ============================================================

function sortSlots(slots = []) {
  return [...slots].sort((a, b) => {
    const [ah, am] = String(a)
      .split(':')
      .map(Number);

    const [bh, bm] = String(b)
      .split(':')
      .map(Number);

    return (
      ah * 60 +
      am -
      (bh * 60 + bm)
    );
  });
}

/**
- Slot bắt đầu chỉ được phép:
 *
- 00:00
- 00:30
- 01:00
- ...
- 23:00
- 23:30
 *
- 24:00 KHÔNG phải slot bắt đầu.
 */
function validateSlotFormat(slot) {
  return /^(?:[01]\d|2[0-3]):(?:00|30)$/.test(
    String(slot || '').trim()
  );
}

// ============================================================
// TIME CONVERSION
// ============================================================

/**
- Chuyển HH:mm thành số phút.
 *
- Ví dụ:
- 00:00 -> 0
- 07:30 -> 450
- 23:30 -> 1410
- 24:00 -> 1440
 */
function timeToMinutes(
  time,
  allow24 = false
) {
  const value = String(time || '').trim();

  if (
    allow24 &&
    value === '24:00'
  ) {
    return 24 * 60;
  }

  const match =
    /^(?:[01]\d|2[0-3]):(?:00|30)$/.exec(
      value
    );

  if (!match) {
    return null;
  }

  const [hour, minute] =
    value.split(':').map(Number);

  return hour * 60 + minute;
}

/**
- Chuẩn hóa giờ.
 *
- openingTime:
- 00:00 -> 23:30
 *
- closingTime:
- 00:30 -> 24:00
 */
function normalizeYardTime(
  value,
  allow24 = false
) {
  const minutes =
    timeToMinutes(
      value,
      allow24
    );

  if (minutes === null) {
    return null;
  }

  if (
    minutes === 24 * 60
  ) {
    return '24:00';
  }

  const hour =
    Math.floor(minutes / 60);

  const minute =
    minutes % 60;

  return (
    `${String(hour).padStart(2, '0')}:` +
    `${String(minute).padStart(2, '0')}`
  );
}

function minutesToTime(minutes) {
  if (
    minutes === 24 * 60
  ) {
    return '24:00';
  }

  const hour =
    Math.floor(minutes / 60);

  const minute =
    minutes % 60;

  return (
    `${String(hour).padStart(2, '0')}:` +
    `${String(minute).padStart(2, '0')}`
  );
}

// ============================================================
// YARD OPERATING SCHEDULE
// ============================================================

function getYardOperatingSchedule(yard) {
  const openingTime =
    normalizeYardTime(
      yard?.openingTime,
      false
    );

  const closingTime =
    normalizeYardTime(
      yard?.closingTime,
      true
    );

  if (!openingTime) {
    throw new Error(
      `Giờ mở sân không hợp lệ: ${yard?.openingTime}. ` +
      'Giờ mở sân phải từ 00:00 đến 23:30 và theo mốc 30 phút.'
    );
  }

  if (!closingTime) {
    throw new Error(
      `Giờ đóng sân không hợp lệ: ${yard?.closingTime}. ` +
      'Giờ đóng sân phải từ 00:30 đến 24:00 và theo mốc 30 phút.'
    );
  }

  const openingMinutes =
    timeToMinutes(
      openingTime,
      false
    );

  const closingMinutes =
    timeToMinutes(
      closingTime,
      true
    );

  if (
    openingMinutes === null ||
    closingMinutes === null
  ) {
    throw new Error(
      'Không thể xác định giờ hoạt động của sân.'
    );
  }

  if (
    closingMinutes <= openingMinutes
  ) {
    throw new Error(
      `Giờ đóng sân (${closingTime}) phải lớn hơn ` +
      `giờ mở sân (${openingTime}).`
    );
  }

  if (
    openingMinutes % 30 !== 0
  ) {
    throw new Error(
      `Giờ mở sân ${openingTime} phải nằm trên mốc 00 hoặc 30 phút.`
    );
  }

  if (
    closingMinutes % 30 !== 0
  ) {
    throw new Error(
      `Giờ đóng sân ${closingTime} phải nằm trên mốc 00 hoặc 30 phút.`
    );
  }

  const timeSlots = [];

  /**
- Ví dụ:
   *
- opening = 06:00
- closing = 23:00
   *
- slot cuối = 22:30
   *
- opening = 06:00
- closing = 24:00
   *
- slot cuối = 23:30
   *
- 24:00 KHÔNG được thêm vào timeSlots.
   */
  for (
    let minutes = openingMinutes;
    minutes + 30 <= closingMinutes;
    minutes += 30
  ) {
    timeSlots.push(
      minutesToTime(minutes)
    );
  }

  if (!timeSlots.length) {
    throw new Error(
      `Khoảng giờ hoạt động ${openingTime} - ${closingTime} ` +
      'không đủ một slot 30 phút.'
    );
  }

  return {
    openingTime,
    closingTime,
    openingMinutes,
    closingMinutes,
    timeSlots
  };
}

// ============================================================
// CHECK SLOT WITHIN YARD HOURS
// ============================================================

function isSlotWithinYardOperatingHours(
  slot,
  openingTime,
  closingTime
) {
  const slotMinutes =
    timeToMinutes(
      slot,
      false
    );

  const openingMinutes =
    timeToMinutes(
      openingTime,
      false
    );

  const closingMinutes =
    timeToMinutes(
      closingTime,
      true
    );

  if (
    slotMinutes === null ||
    openingMinutes === null ||
    closingMinutes === null
  ) {
    return false;
  }

  if (
    slotMinutes < openingMinutes
  ) {
    return false;
  }

  const slotEndMinutes =
    slotMinutes + 30;

  if (
    slotEndMinutes > closingMinutes
  ) {
    return false;
  }

  return true;
}

// ============================================================
// REAL-TIME SLOT
// ============================================================

/**
- Chuyển:
 *
- DD/MM/YYYY + HH:mm
 *
- thành JavaScript Date.
 */
function parseBookingDateTime(
  dateString,
  timeString
) {
  const date =
    String(dateString || '').trim();

  const time =
    String(timeString || '').trim();

  if (!isValidDateDMY(date)) {
    return null;
  }

  if (!validateSlotFormat(time)) {
    return null;
  }

  const [
    day,
    month,
    year
  ] = date
    .split('/')
    .map(Number);

  const [
    hour,
    minute
  ] = time
    .split(':')
    .map(Number);

  return new Date(
    year,
    month - 1,
    day,
    hour,
    minute,
    0,
    0
  );
}

/**
- Kiểm tra một slot đã bắt đầu hay chưa.
 *
- Ví dụ:
 *
- 04/10/2026 10:56
 *
- 10:30 => true
- 10:00 => true
- 11:00 => false
 */
function isPastBookingSlot(
  dateString,
  slot
) {
  const slotDateTime =
    parseBookingDateTime(
      dateString,
      slot
    );

  if (!slotDateTime) {
    return true;
  }

  return (
    slotDateTime.getTime() <=
    Date.now()
  );
}

/**
- Lấy toàn bộ slot đã bắt đầu/đã qua
- theo ngày đang xem.
 */
function getPastSlots(
  dateString,
  slots = []
) {
  const sourceSlots =
    Array.isArray(slots)
      ? slots
      : [];

  return [
    ...new Set(
      sourceSlots
        .map(slot =>
          String(slot).trim()
        )
        .filter(slot =>
          validateSlotFormat(slot)
        )
        .filter(slot =>
          isPastBookingSlot(
            dateString,
            slot
          )
        )
    )
  ];
}

// ============================================================
// SUBFIELD
// ============================================================

function isBookableSubField(subField) {
  if (!subField) {
    return false;
  }

  return [
    'active',
    'available'
  ].includes(
    String(
      subField.status
    ).toLowerCase()
  );
}

function normalizeSubField(subField) {
  if (!subField) {
    return null;
  }

  return {
    _id: normalizeId(
      subField._id
    ),

    id: normalizeId(
      subField._id
    ),

    yardId: normalizeId(
      subField.yardId
    ),

    name:
      subField.name || '',

    typeYardId:
      normalizeId(
        subField.typeYardId
      ),

    status:
      subField.status ||
      'available'
  };
}

// ============================================================
// DATABASE LOOKUP
// ============================================================

async function getCategoryByYard(yard) {
  if (!yard?.categoryId) {
    return null;
  }

  try {
    return await Category.findById(
      normalizeId(
        yard.categoryId
      )
    ).lean();
  } catch (error) {
    return null;
  }
}

async function getTypeYardBySubField(
  subField
) {
  if (!subField?.typeYardId) {
    return null;
  }

  try {
    return await TypeYard.findById(
      normalizeId(
        subField.typeYardId
      )
    ).lean();
  } catch (error) {
    return null;
  }
}

async function getAreaByYard(yard) {
  if (!yard?.areaId) {
    return null;
  }

  try {
    return await Area.findById(
      normalizeId(
        yard.areaId
      )
    ).lean();
  } catch (error) {
    return null;
  }
}

async function getYardInformation(yard) {
  const [
    category,
    area
  ] = await Promise.all([
    getCategoryByYard(yard),
    getAreaByYard(yard)
  ]);

  return {
    category,
    area
  };
}

// ============================================================
// PRICE & SERVICES
// ============================================================

function calculateSlotPrice(
  slots = [],
  priceMorning = 0,
  priceEvening = 0
) {
  let total = 0;

  for (const slot of slots) {
    const [hour] =
      String(slot)
        .split(':')
        .map(Number);

    const hourlyPrice =
      hour < 18
        ? Number(
            priceMorning || 0
          )
        : Number(
            priceEvening || 0
          );

    // 1 slot = 30 phút
    total += hourlyPrice / 2;
  }

  return Math.round(total);
}

async function resolveBookingServices(yardId, rawServices) {
  if (!Array.isArray(rawServices) || rawServices.length === 0) {
    return {
      services: [],
      servicesTotal: 0
    };
  }

  const quantityMap = new Map();

  for (const item of rawServices) {
    const serviceId = String(
      item?.serviceId || item?._id || ''
    ).trim();
    const quantity = Number(item?.quantity);

    if (!serviceId) {
      throw new Error('Dịch vụ đi kèm thiếu serviceId.');
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('Số lượng dịch vụ đi kèm phải là số nguyên lớn hơn 0.');
    }

    quantityMap.set(
      serviceId,
      (quantityMap.get(serviceId) || 0) + quantity
    );
  }

  const serviceIds = [...quantityMap.keys()];

  const dbServices = await Service.find({
    _id: { $in: serviceIds },
    yardId: String(yardId),
    status: 'active'
  }).lean();

  if (dbServices.length !== serviceIds.length) {
    throw new Error(
      'Một hoặc nhiều dịch vụ đi kèm không tồn tại hoặc không thuộc sân này.'
    );
  }

  const dbServiceMap = new Map(
    dbServices.map((s) => [String(s._id).trim(), s])
  );

  const services = [];
  let servicesTotal = 0;

  for (const [serviceId, quantity] of quantityMap.entries()) {
    const doc = dbServiceMap.get(serviceId);
    const price = toMoney(doc?.price);
    const lineTotal = toMoney(price * quantity);

    servicesTotal += lineTotal;

    services.push({
      serviceId: String(doc._id).trim(),
      name: String(doc.name || '').trim(),
      unit: String(doc.unit || 'lượt').trim() || 'lượt',
      price,
      quantity,
      lineTotal
    });
  }

  return {
    services,
    servicesTotal: toMoney(servicesTotal)
  };
}

// ============================================================
// VALIDATE CONTINUOUS SLOTS
// ============================================================

function validateContinuousSlots(
  slots = []
) {
  if (!slots.length) {
    return false;
  }

  const sorted =
    sortSlots(slots);

  for (
    let i = 1;
    i < sorted.length;
    i++
  ) {
    const [
      prevH,
      prevM
    ] = sorted[i - 1]
      .split(':')
      .map(Number);

    const [
      currH,
      currM
    ] = sorted[i]
      .split(':')
      .map(Number);

    const previousMinutes =
      prevH * 60 + prevM;

    const currentMinutes =
      currH * 60 + currM;

    if (
      currentMinutes -
      previousMinutes !== 30
    ) {
      return false;
    }
  }

  return true;
}

// ============================================================
// GET END TIME
// ============================================================

function calculateEndTime(
  sortedSlots = []
) {
  if (!sortedSlots.length) {
    return null;
  }

  const [
    lastHour,
    lastMinute
  ] = sortedSlots[
    sortedSlots.length - 1
  ]
    .split(':')
    .map(Number);

  const endMinutes =
    lastHour * 60 +
    lastMinute +
    30;

  if (
    endMinutes === 24 * 60
  ) {
    return '24:00';
  }

  const endHour =
    Math.floor(endMinutes / 60);

  const endMinute =
    endMinutes % 60;

  return (
    `${String(endHour).padStart(2, '0')}:` +
    `${String(endMinute).padStart(2, '0')}`
  );
}

// ============================================================
// FIND BOOKING
// ============================================================

/**
- Tìm booking bằng:
 *
- bookingCode:
- BKC12345
 *
- hoặc internal booking ID:
- BK001
- BK002
 */
async function findBookingByIdentifier(
  identifier,
  options = {}
) {
  const value =
    String(identifier || '')
      .trim()
      .toUpperCase();

  if (!value) {
    return null;
  }

  let query;

  // ==========================================================
  // BOOKING CODE
  // ==========================================================

  if (
    isValidBookingCode(value)
  ) {
    query =
      Booking.findOne({
        bookingCode: value
      });
  }

  // ==========================================================
  // INTERNAL BOOKING ID
  // ==========================================================

  else if (
    isValidBookingId(value)
  ) {
    query =
      Booking.findOne({
        _id: value
      });
  }

  // ==========================================================
  // INVALID
  // ==========================================================

  else {
    return null;
  }

  if (options.lean) {
    query = query.lean();
  }

  return query.exec();
}

/**
- Tìm booking và kiểm tra customer.
 */
async function findCustomerBooking(
  identifier,
  customerId,
  options = {}
) {
  const booking =
    await findBookingByIdentifier(
      identifier,
      options
    );

  if (!booking) {
    return null;
  }

  if (
    String(
      booking.customer
    ).trim() !==
    String(customerId).trim()
  ) {
    return null;
  }

  return booking;
}

// ============================================================
// SLOT STATUS
// ============================================================

async function getSlotStatus({
  yardId,
  subFieldId,
  date,
  openingTime,
  closingTime,
  timeSlots
}) {
  const normalizedYardId =
    normalizeId(yardId);

  const normalizedSubFieldId =
    normalizeId(subFieldId);

  const databaseDate =
    normalizeBookingDate(date);

  if (!databaseDate) {
    throw new Error(
      `Ngày đặt sân không hợp lệ: ${date}. ` +
      'Định dạng phải là DD/MM/YYYY.'
    );
  }

  const yardSchedule =
    getYardOperatingSchedule({
      openingTime,
      closingTime
    });

  const yardTimeSlots =
    Array.isArray(timeSlots) &&
    timeSlots.length
      ? timeSlots
      : yardSchedule.timeSlots;

  // Chỉ sử dụng các slot thực sự thuộc giờ hoạt động
  const validYardTimeSlots =
    yardTimeSlots.filter(slot =>
      validateSlotFormat(slot) &&
      isSlotWithinYardOperatingHours(
        slot,
        yardSchedule.openingTime,
        yardSchedule.closingTime
      )
    );

  const now =
    new Date();

  // ==========================================================
  // PAST SLOTS
  // ==========================================================

  const pastSlots =
    new Set(
      getPastSlots(
        databaseDate,
        validYardTimeSlots
      )
    );

  // ==========================================================
  // BOOKINGS
  // ==========================================================

  const bookings =
    await Booking.find({
      yard:
        normalizedYardId,

      subFieldId:
        normalizedSubFieldId,

      date:
        databaseDate,

      status: {
        $in: [
          BOOKING_STATUS.HOLDING,
          BOOKING_STATUS.PENDING_PAYMENT,
          BOOKING_STATUS.PAID
        ]
      }
    }).lean();

  const bookedSlots =
    new Set();

  for (const booking of bookings) {
    // ========================================================
    // HOLDING HẾT HẠN
    // ========================================================

    if (
      booking.status ===
        BOOKING_STATUS.HOLDING &&
      booking.expiresAt &&
      new Date(
        booking.expiresAt
      ) <= now
    ) {
      continue;
    }

    // ========================================================
    // BOOKED SLOTS
    // ========================================================

    for (
      const slot of
      booking.slots || []
    ) {
      const normalizedSlot =
        String(slot).trim();

      if (
        validateSlotFormat(
          normalizedSlot
        ) &&
        validYardTimeSlots.includes(
          normalizedSlot
        )
      ) {
        bookedSlots.add(
          normalizedSlot
        );
      }
    }
  }

  // ==========================================================
  // BOOKING SLOT LOCK
  // ==========================================================

  const locks =
    await BookingSlotLock.find({
      yard:
        normalizedYardId,

      subFieldId:
        normalizedSubFieldId,

      date:
        databaseDate,

      $or: [
        {
          isPermanent: true
        },
        {
          isPermanent: false,
          expiresAt: null
        },
        {
          isPermanent: false,
          expiresAt: {
            $gt: now
          }
        }
      ]
    }).lean();

  const lockedSlots =
    new Set();

  const ownerBlocks = await FieldBlock.find({
    yardId: normalizedYardId,
    subFieldId: normalizedSubFieldId,
    date: databaseDate
  }).select('slot').lean();

  for (const block of ownerBlocks) {
    const slot = String(block.slot || '').trim();
    if (validYardTimeSlots.includes(slot) && !bookedSlots.has(slot)) lockedSlots.add(slot);
  }

  for (
    const lock of locks
  ) {
    const slot =
      String(
        lock.slot || ''
      ).trim();

    if (
      !validateSlotFormat(slot)
    ) {
      continue;
    }

    if (
      !validYardTimeSlots.includes(
        slot
      )
    ) {
      continue;
    }

    // Booking ưu tiên hơn lock
    if (
      bookedSlots.has(slot)
    ) {
      continue;
    }

    lockedSlots.add(slot);
  }

  // ==========================================================
  // EVENT SLOTS
  // ==========================================================

  const eventSlots = [
    ...new Set([
      ...bookedSlots,
      ...lockedSlots,
      ...pastSlots
    ])
  ];

  // ==========================================================
  // RETURN
  // ==========================================================

  return {
    openingTime:
      yardSchedule.openingTime,

    closingTime:
      yardSchedule.closingTime,

    timeSlots:
      validYardTimeSlots,

    bookedSlots: [
      ...bookedSlots
    ],

    lockedSlots: [
      ...lockedSlots
    ],

    pastSlots: [
      ...pastSlots
    ],

    eventSlots
  };
}

// ============================================================
// RENDER BOOKING DETAIL
// ============================================================

async function renderBookingDetail(
  request,
  reply
) {
  try {
    const yardId =
      normalizeId(
        request.params.id
      );

    if (!yardId) {
      return reply
        .code(400)
        .send(
          'ID sân không hợp lệ.'
        );
    }

    const yard =
      await Yard.findById(
        yardId
      ).lean();

    if (!yard) {
      return reply
        .code(404)
        .send(
          'Không tìm thấy sân.'
        );
    }

    if (
      String(yard.status)
        .toLowerCase() !==
      'active'
    ) {
      return reply
        .code(400)
        .send(
          'Sân hiện không hoạt động.'
        );
    }

    const yardSchedule =
      getYardOperatingSchedule(
        yard
      );

    const [
      { category, area },
      yardServices
    ] = await Promise.all([
      getYardInformation(yard),
      Service.find({
        yardId,
        status: 'active'
      })
        .sort({ createdAt: -1 })
        .lean()
    ]);

    const subFields =
      await SubField.find({
        yardId,

        status: {
          $in: [
            'active',
            'available'
          ]
        }
      }).lean();

    const activeSubFields =
      await Promise.all(
        subFields.map(
          async subField => {
            const typeYard =
              await getTypeYardBySubField(
                subField
              );

            return {
              ...normalizeSubField(
                subField
              ),

              typeYard
            };
          }
        )
      );

    return reply.view(
      'booking-detail.pug',
      {
        title:
          `Đặt sân ${yard.name || ''}`,

        activePage:
          'booking',

        yard,

        yardId:
          normalizeId(
            yard._id
          ),

        bookingYardId:
          normalizeId(
            yard._id
          ),

        yardName:
          yard.name || '',

        bookingYardName:
          yard.name || '',

        ownerId:
          normalizeId(
            yard.ownerId
          ),

        areaId:
          normalizeId(
            yard.areaId
          ),

        areaName:
          area?.name ||
          area?.city ||
          '',

        bookingAreaName:
          area?.name ||
          area?.city ||
          '',

        bookingAddress:
          yard.location ||
          '',

        categoryId:
          normalizeId(
            yard.categoryId
          ),

        categoryName:
          category?.name ||
          '',

        priceMorning:
          Number(
            yard.priceMorning || 0
          ),

        bookingMorningPrice:
          Number(
            yard.priceMorning || 0
          ),

        priceEvening:
          Number(
            yard.priceEvening || 0
          ),

        bookingEveningPrice:
          Number(
            yard.priceEvening || 0
          ),

        openingTime:
          yardSchedule.openingTime,

        closingTime:
          yardSchedule.closingTime,

        bookingTimeSlots:
          yardSchedule.timeSlots,

        description:
          yard.description ||
          '',

        image:
          yard.image ||
          '',

        subImages:
          Array.isArray(
            yard.subImages
          )
            ? yard.subImages
            : [],

        activeSubFields,

        yardServices,

        services:
          yardServices
      }
    );
  } catch (error) {
    console.error(
      '❌ LỖI TẢI TRANG ĐẶT SÂN:'
    );

    console.error(
      'message:',
      error?.message
    );

    console.error(
      'stack:',
      error?.stack
    );

    console.error(
      'full error:',
      error
    );

    return reply
      .code(500)
      .send(
        'Lỗi tải trang đặt sân.'
      );
  }
}

// ============================================================
// GET BOOKING SLOTS
// ============================================================

async function getBookingSlots(
  request,
  reply
) {
  try {
    const {
      yardId,
      subFieldId,
      date
    } =
      request.query || {};

    const normalizedYardId =
      normalizeId(yardId);

    const normalizedSubFieldId =
      normalizeId(subFieldId);

    // ========================================================
    // VALIDATE YARD
    // ========================================================

    if (!normalizedYardId) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Thiếu yardId.'
        });
    }

    // ========================================================
    // DATE
    // ========================================================

    const databaseDate =
      normalizeBookingDate(date);

    if (!databaseDate) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Ngày đặt sân không hợp lệ. Vui lòng nhập theo định dạng DD/MM/YYYY.'
        });
    }

    // ========================================================
    // GET YARD
    // ========================================================

    const yard =
      await Yard.findById(
        normalizedYardId
      ).lean();

    if (!yard) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy sân.'
        });
    }

    if (
      String(yard.status)
        .toLowerCase() !==
      'active'
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Sân hiện không hoạt động.'
        });
    }

    const yardSchedule =
      getYardOperatingSchedule(
        yard
      );

    const {
      category,
      area
    } =
      await getYardInformation(
        yard
      );

    // ========================================================
    // ALL SUBFIELDS
    // ========================================================

    if (!normalizedSubFieldId) {
      const subFields =
        await SubField.find({
          yardId:
            normalizedYardId,

          status: {
            $in: [
              'active',
              'available'
            ]
          }
        }).lean();

      const data =
        await Promise.all(
          subFields.map(
            async subField => {
              const typeYard =
                await getTypeYardBySubField(
                  subField
                );

              const slotStatus =
                await getSlotStatus({
                  yardId:
                    normalizedYardId,

                  subFieldId:
                    normalizeId(
                      subField._id
                    ),

                  date:
                    databaseDate,

                  openingTime:
                    yardSchedule.openingTime,

                  closingTime:
                    yardSchedule.closingTime,

                  timeSlots:
                    yardSchedule.timeSlots
                });

              const subFieldId =
                normalizeId(
                  subField._id
                );

              return {
                subField:
                  normalizeSubField(
                    subField
                  ),

                typeYard,

                bookedSlots:
                  (slotStatus.bookedSlots || [])
                    .map(slot => {
                      const value =
                        String(slot || '').trim();

                      if (!value) return '';

                      if (value.includes('|')) {
                        return value;
                      }

                      return `${subFieldId}|${value}`;
                    })
                    .filter(Boolean),

                lockedSlots:
                  (slotStatus.lockedSlots || [])
                    .map(slot => {
                      const value =
                        String(slot || '').trim();

                      if (!value) return '';

                      if (value.includes('|')) {
                        return value;
                      }

                      return `${subFieldId}|${value}`;
                    })
                    .filter(Boolean),

                pastSlots:
                  (slotStatus.pastSlots || [])
                    .map(slot => {
                      const value =
                        String(slot || '').trim();

                      if (!value) return '';

                      if (value.includes('|')) {
                        return value;
                      }

                      return `${subFieldId}|${value}`;
                    })
                    .filter(Boolean),

                eventSlots:
                  (slotStatus.eventSlots || [])
                    .map(slot => {
                      const value =
                        String(slot || '').trim();

                      if (!value) return '';

                      if (value.includes('|')) {
                        return value;
                      }

                      return `${subFieldId}|${value}`;
                    })
                    .filter(Boolean)
              };
            }
          )
        );

      const bookedSlots =
        data.flatMap(item => item.bookedSlots || []);

      const lockedSlots =
        data.flatMap(item => item.lockedSlots || []);

      const pastSlots =
        data.flatMap(item => item.pastSlots || []);

      return reply.send({
        success: true,

        data: {
          yard: {
            _id:
              normalizeId(
                yard._id
              ),

            name:
              yard.name || ''
          },

          category,

          area,

          subFields:
            data,

          bookedSlots,
          lockedSlots,
          pastSlots,
          eventSlots:
            [...new Set([
              ...bookedSlots,
              ...lockedSlots,
              ...pastSlots
            ])]
        }
      });
    }

    // ========================================================
    // ONE SUBFIELD
    // ========================================================

    const subField =
      await SubField.findOne({
        _id:
          normalizedSubFieldId,

        yardId:
          normalizedYardId
      }).lean();

    if (!subField) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy sân con.'
        });
    }

    if (
      !isBookableSubField(
        subField
      )
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Sân con hiện không thể đặt.'
        });
    }

    const typeYard =
      await getTypeYardBySubField(
        subField
      );

    const slotStatus =
      await getSlotStatus({
        yardId:
          normalizedYardId,

        subFieldId:
          normalizeId(
            subField._id
          ),

        date:
          databaseDate,

        openingTime:
          yardSchedule.openingTime,

        closingTime:
          yardSchedule.closingTime,

        timeSlots:
          yardSchedule.timeSlots
      });

    const currentSubFieldId =
      normalizeId(
        subField._id
      );

    return reply.send({
      success: true,

      data: {
        yard: {
          _id:
            normalizeId(
              yard._id
            ),

          name:
            yard.name || ''
        },

        category,

        area,

        subField:
          normalizeSubField(
            subField
          ),

        typeYard,

        bookedSlots:
          (slotStatus.bookedSlots || [])
            .map(slot => {
              const value =
                String(slot || '').trim();

              if (!value) return '';

              if (value.includes('|')) {
                return value;
              }

              return `${currentSubFieldId}|${value}`;
            })
            .filter(Boolean),

        lockedSlots:
          (slotStatus.lockedSlots || [])
            .map(slot => {
              const value =
                String(slot || '').trim();

              if (!value) return '';

              if (value.includes('|')) {
                return value;
              }

              return `${currentSubFieldId}|${value}`;
            })
            .filter(Boolean),

        pastSlots:
          (slotStatus.pastSlots || [])
            .map(slot => {
              const value =
                String(slot || '').trim();

              if (!value) return '';

              if (value.includes('|')) {
                return value;
              }

              return `${currentSubFieldId}|${value}`;
            })
            .filter(Boolean),

        eventSlots:
          (slotStatus.eventSlots || [])
            .map(slot => {
              const value =
                String(slot || '').trim();

              if (!value) return '';

              if (value.includes('|')) {
                return value;
              }

              return `${currentSubFieldId}|${value}`;
            })
            .filter(Boolean)
      }
    });
  } catch (error) {
    request.log.error(
      error,
      'Lỗi lấy booking slots'
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          error?.message ||
          'Không thể lấy trạng thái khung giờ.'
      });
  }
}

// ============================================================
// CREATE BOOKING
// ============================================================

async function createBooking(
  request,
  reply
) {
  try {
    // ========================================================
    // USER
    // ========================================================

    const userId =
      getUserId(request);

    if (!userId) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Vui lòng đăng nhập để đặt sân.'
        });
    }

    // ========================================================
    // REQUEST DATA
    // ========================================================

    const {
      yardId,
      subFieldId,
      date,
      slots,
      services: rawServices
    } =
      request.body || {};

    const normalizedYardId =
      normalizeId(yardId);

    const normalizedSubFieldId =
      normalizeId(subFieldId);

    // ========================================================
    // VALIDATE YARD
    // ========================================================

    if (!normalizedYardId) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Thiếu yardId.'
        });
    }

    // ========================================================
    // VALIDATE SUBFIELD
    // ========================================================

    if (!normalizedSubFieldId) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Thiếu subFieldId.'
        });
    }

    // ========================================================
    // DATE
    // ========================================================

    const databaseDate =
      normalizeBookingDate(date);

    if (!databaseDate) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Ngày đặt sân không hợp lệ. Vui lòng sử dụng định dạng DD/MM/YYYY.'
        });
    }

    // ========================================================
    // VALIDATE SLOTS
    // ========================================================

    if (
      !Array.isArray(slots) ||
      slots.length === 0
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng chọn ít nhất một khung giờ.'
        });
    }

    const uniqueSlots = [
      ...new Set(
        slots.map(slot =>
          String(slot).trim()
        )
      )
    ];

    const invalidSlots =
      uniqueSlots.filter(
        slot =>
          !validateSlotFormat(
            slot
          )
      );

    if (invalidSlots.length) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Khung giờ không hợp lệ.',
          invalidSlots
        });
    }

    const sortedSlots =
      sortSlots(uniqueSlots);

    // ========================================================
    // GET YARD
    // ========================================================

    const yard =
      await Yard.findById(
        normalizedYardId
      ).lean();

    if (!yard) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy sân.'
        });
    }

    if (
      String(yard.status)
        .toLowerCase() !==
      'active'
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Sân hiện không hoạt động.'
        });
    }

    // ========================================================
    // YARD SCHEDULE
    // ========================================================

    const yardSchedule =
      getYardOperatingSchedule(
        yard
      );

    // ========================================================
    // CHECK SLOT NẰM TRONG GIỜ HOẠT ĐỘNG
    // ========================================================

    const outsideOperatingHours =
      sortedSlots.filter(
        slot =>
          !isSlotWithinYardOperatingHours(
            slot,
            yardSchedule.openingTime,
            yardSchedule.closingTime
          )
      );

    if (
      outsideOperatingHours.length
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            `Khung giờ nằm ngoài giờ hoạt động của sân ` +
            `(${yardSchedule.openingTime} - ${yardSchedule.closingTime}).`,
          invalidSlots:
            outsideOperatingHours
        });
    }

    // ========================================================
    // CHECK REAL-TIME
    // ========================================================

    const pastSlots =
      sortedSlots.filter(
        slot =>
          isPastBookingSlot(
            databaseDate,
            slot
          )
      );

    if (pastSlots.length) {
      return reply
        .code(409)
        .send({
          success: false,
          message:
            'Một hoặc nhiều khung giờ đã bắt đầu hoặc đã qua. Vui lòng chọn khung giờ khác.',
          pastSlots
        });
    }

    // ========================================================
    // CONTINUOUS
    // ========================================================

    if (
      !validateContinuousSlots(
        sortedSlots
      )
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Các khung giờ phải liên tục 30 phút.'
        });
    }

    // ========================================================
    // YARD INFORMATION
    // ========================================================

    const {
      category,
      area
    } =
      await getYardInformation(
        yard
      );

    // ========================================================
    // GET SUBFIELD
    // ========================================================

    const subField =
      await SubField.findOne({
        _id:
          normalizedSubFieldId,

        yardId:
          normalizedYardId
      }).lean();

    if (!subField) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy sân con.'
        });
    }

    if (
      !isBookableSubField(
        subField
      )
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Sân con hiện không thể đặt.'
        });
    }

    // ========================================================
    // TYPE YARD
    // ========================================================

    const typeYard =
      await getTypeYardBySubField(
        subField
      );

    // ========================================================
    // CHECK CATEGORY
    // ========================================================

    if (
      yard.categoryId &&
      subField.typeYardId &&
      typeYard?.categoryId &&
      !sameId(
        yard.categoryId,
        typeYard.categoryId
      )
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Loại sân không thuộc đúng danh mục của sân.'
        });
    }

    // ========================================================
    // SERVICES & PRICE
    // ========================================================

    const {
      services: resolvedServices,
      servicesTotal
    } = await resolveBookingServices(
      normalizedYardId,
      rawServices
    );

    const yardSubtotal =
      calculateSlotPrice(
        sortedSlots,
        yard.priceMorning,
        yard.priceEvening
      );

    const subtotal =
      toMoney(yardSubtotal + servicesTotal);

    const discountAmount = 0;

    const totalPrice =
      Math.max(
        0,
        toMoney(subtotal - discountAmount)
      );

    // ========================================================
    // CHECK EXISTING HOLDING
    // ========================================================

    const now =
      new Date();

    const existingHolding =
      await Booking.findOne({
        customer:
          String(userId),

        yard:
          normalizedYardId,

        subFieldId:
          normalizedSubFieldId,

        date:
          databaseDate,

        status:
          BOOKING_STATUS.HOLDING,

        expiresAt: {
          $gt: now
        },

        slots: {
          $all:
            sortedSlots
        }
      }).lean();

    if (existingHolding) {
      const existingBookingId =
        String(
          existingHolding._id
        );

      const existingServices = Array.isArray(existingHolding.services)
        ? existingHolding.services
        : [];

      const existingServicesTotal =
        existingHolding.servicesTotal !== undefined &&
        existingHolding.servicesTotal !== null
          ? toMoney(existingHolding.servicesTotal)
          : toMoney(
              existingServices.reduce(
                (sum, item) => sum + toMoney(item.lineTotal),
                0
              )
            );

      const existingSubtotal =
        existingHolding.subtotal !== undefined &&
        existingHolding.subtotal !== null
          ? toMoney(existingHolding.subtotal)
          : subtotal;

      const existingYardSubtotal =
        existingHolding.yardSubtotal !== undefined &&
        existingHolding.yardSubtotal !== null
          ? toMoney(existingHolding.yardSubtotal)
          : Math.max(0, existingSubtotal - existingServicesTotal);

      const existingDiscount =
        toMoney(existingHolding.discountAmount || 0);

      const existingTotalPrice =
        existingHolding.totalPrice !== undefined &&
        existingHolding.totalPrice !== null
          ? toMoney(existingHolding.totalPrice)
          : Math.max(0, existingSubtotal - existingDiscount);

      return reply.send({
        success: true,

        message:
          'Bạn đã có đơn đang giữ sân.',

        bookingId:
          existingBookingId,

        bookingCode:
          existingHolding.bookingCode,

        services:
          existingServices,

        yardSubtotal:
          existingYardSubtotal,

        servicesTotal:
          existingServicesTotal,

        subtotal:
          existingSubtotal,

        discountAmount:
          existingDiscount,

        totalPrice:
          existingTotalPrice,

        booking: {
          _id:
            existingBookingId,

          bookingId:
            existingBookingId,

          bookingCode:
            existingHolding.bookingCode,

          status:
            existingHolding.status,

          paymentStatus:
            existingHolding.payment?.status ||
            null,

          customer:
            existingHolding.customer,

          date:
            existingHolding.date,

          expiresAt:
            existingHolding.expiresAt,

          services:
            existingServices,

          yardSubtotal:
            existingYardSubtotal,

          servicesTotal:
            existingServicesTotal,

          totalPrice:
            existingTotalPrice,

          subtotal:
            existingSubtotal,

          discountAmount:
            existingDiscount
        }
      });
    }

    // ========================================================
    // CHECK SLOT AVAILABILITY
    // ========================================================

    const slotStatus =
      await getSlotStatus({
        yardId:
          normalizedYardId,

        subFieldId:
          normalizedSubFieldId,

        date:
          databaseDate,

        openingTime:
          yardSchedule.openingTime,

        closingTime:
          yardSchedule.closingTime,

        timeSlots:
          yardSchedule.timeSlots
      });

    const unavailableSlots =
      sortedSlots.filter(
        slot =>
          slotStatus.bookedSlots.includes(
            slot
          ) ||
          slotStatus.lockedSlots.includes(
            slot
          ) ||
          slotStatus.pastSlots.includes(
            slot
          )
      );

    if (
      unavailableSlots.length
    ) {
      const bookedSlots =
        sortedSlots.filter(
          slot =>
            slotStatus.bookedSlots.includes(
              slot
            )
        );

      const lockedSlots =
        sortedSlots.filter(
          slot =>
            slotStatus.lockedSlots.includes(
              slot
            )
        );

      const pastSlots =
        sortedSlots.filter(
          slot =>
            slotStatus.pastSlots.includes(
              slot
            )
        );

      return reply
        .code(409)
        .send({
          success: false,

          message:
            'Một hoặc nhiều khung giờ không còn khả dụng.',

          unavailableSlots,

          bookedSlots,

          lockedSlots,

          pastSlots
        });
    }

    // ========================================================
    // TIME
    // ========================================================

    const startTime =
      sortedSlots[0];

    const endTime =
      calculateEndTime(
        sortedSlots
      );

    // ========================================================
    // HOLD SLOTS
    // ========================================================

    const savedBooking =
      await bookingLockService.holdSlots({
        yardId:
          normalizedYardId,

        subFieldId:
          normalizedSubFieldId,

        subFieldName:
          subField.name || '',

        categoryId:
          normalizeId(
            yard.categoryId
          ),

        categoryName:
          category?.name || '',

        typeYardId:
          normalizeId(
            subField.typeYardId
          ),

        typeYardName:
          typeYard?.name || '',

        customerId:
          String(userId),

        date:
          databaseDate,

        slots:
          sortedSlots,

        services:
          resolvedServices,

        yardSubtotal,

        servicesTotal,

        subtotal,

        discountAmount,

        totalPrice,

        voucher:
          null
      });

    // ========================================================
    // GET BOOKING ID
    // ========================================================

    const bookingId =
      String(
        savedBooking?._id || ''
      ).trim();

    // ========================================================
    // GET BOOKING CODE
    // ========================================================

    const bookingCode =
      normalizeBookingCode(
        savedBooking?.bookingCode
      );

    // ========================================================
    // VALIDATE INTERNAL ID
    // ========================================================

    if (
      !/^BK\d{3,}$/.test(
        bookingId
      )
    ) {
      request.log.error(
        {
          savedBooking,
          bookingId
        },
        'Booking được tạo nhưng _id nội bộ không hợp lệ'
      );

      return reply
        .code(500)
        .send({
          success: false,
          message:
            'Không thể xác định ID booking.'
        });
    }

    // ========================================================
    // VALIDATE BOOKING CODE
    // ========================================================

    if (
      !isValidBookingCode(
        bookingCode
      )
    ) {
      request.log.error(
        {
          savedBooking,
          bookingCode
        },
        'Booking được tạo nhưng bookingCode không hợp lệ'
      );

      return reply
        .code(500)
        .send({
          success: false,
          message:
            'Không thể xác định mã booking.'
        });
    }

    // ========================================================
    // VALIDATE CUSTOMER
    // ========================================================

    if (
      String(
        savedBooking?.customer || ''
      ).trim() !==
      String(userId).trim()
    ) {
      request.log.error(
        {
          bookingId,
          bookingCode,

          bookingCustomer:
            savedBooking?.customer,

          currentUser:
            userId
        },
        'Booking customer không khớp user đăng nhập'
      );

      return reply
        .code(500)
        .send({
          success: false,
          message:
            'Booking không thuộc người dùng hiện tại.'
        });
    }

    // ========================================================
    // TRANSFER CONTENT
    // ========================================================

    const transferContent =
      `SPORTHUB ${bookingCode}`;

    const finalServices = Array.isArray(savedBooking.services)
      ? savedBooking.services
      : resolvedServices;

    const finalServicesTotal =
      savedBooking.servicesTotal ?? servicesTotal;

    const finalYardSubtotal =
      savedBooking.yardSubtotal ?? yardSubtotal;

    const finalSubtotal =
      savedBooking.subtotal ?? subtotal;

    const finalDiscountAmount =
      savedBooking.discountAmount ?? discountAmount;

    const finalTotalPrice =
      savedBooking.totalPrice ?? totalPrice;

    // ========================================================
    // RESPONSE
    // ========================================================

    return reply
      .code(201)
      .send({
        success: true,

        message:
          'Đã giữ khung giờ thành công.',

        bookingId,

        bookingCode,

        services:
          finalServices,

        yardSubtotal:
          finalYardSubtotal,

        servicesTotal:
          finalServicesTotal,

        subtotal:
          finalSubtotal,

        discountAmount:
          finalDiscountAmount,

        totalPrice:
          finalTotalPrice,

        booking: {
          _id:
            bookingId,

          bookingId,

          bookingCode,

          customer:
            savedBooking.customer,

          status:
            savedBooking.status ||
            BOOKING_STATUS.HOLDING,

          paymentStatus:
            savedBooking.payment?.status ||
            BOOKING_STATUS.HOLDING,

          date:
            savedBooking.date ||
            databaseDate,

          slots:
            savedBooking.slots ||
            sortedSlots,

          startTime:
            savedBooking.startTime ||
            startTime,

          endTime:
            savedBooking.endTime ||
            endTime,

          expiresAt:
            savedBooking.expiresAt ||
            null,

          services:
            finalServices,

          yardSubtotal:
            finalYardSubtotal,

          servicesTotal:
            finalServicesTotal,

          totalPrice:
            finalTotalPrice,

          subtotal:
            finalSubtotal,

          discountAmount:
            finalDiscountAmount
        },

        data: {
          // ==================================================
          // BOOKING IDENTIFIERS
          // ==================================================

          bookingId,

          bookingCode,

          customer:
            savedBooking.customer,

          // ==================================================
          // YARD
          // ==================================================

          yardId:
            normalizedYardId,

          yardName:
            yard.name || '',

          ownerId:
            normalizeId(
              yard.ownerId
            ),

          areaId:
            normalizeId(
              yard.areaId
            ),

          areaName:
            area?.name ||
            area?.city ||
            '',

          area,

          // ==================================================
          // CATEGORY
          // ==================================================

          categoryId:
            normalizeId(
              yard.categoryId
            ),

          categoryName:
            category?.name ||
            '',

          category,

          // ==================================================
          // SUBFIELD
          // ==================================================

          subFieldId:
            normalizedSubFieldId,

          subFieldName:
            subField.name || '',

          typeYardId:
            normalizeId(
              subField.typeYardId
            ),

          typeYardName:
            typeYard?.name ||
            '',

          typeYard,

          // ==================================================
          // YARD SCHEDULE
          // ==================================================

          openingTime:
            yardSchedule.openingTime,

          closingTime:
            yardSchedule.closingTime,

          // ==================================================
          // BOOKING DATE / TIME
          // ==================================================

          date:
            savedBooking.date ||
            databaseDate,

          slots:
            savedBooking.slots ||
            sortedSlots,

          startTime:
            savedBooking.startTime ||
            startTime,

          endTime:
            savedBooking.endTime ||
            endTime,

          // ==================================================
          // SERVICES & PRICE
          // ==================================================

          services:
            finalServices,

          yardSubtotal:
            finalYardSubtotal,

          servicesTotal:
            finalServicesTotal,

          subtotal:
            finalSubtotal,

          discountAmount:
            finalDiscountAmount,

          totalPrice:
            finalTotalPrice,

          // ==================================================
          // STATUS
          // ==================================================

          status:
            savedBooking.status ||
            BOOKING_STATUS.HOLDING,

          paymentStatus:
            savedBooking.payment?.status ||
            BOOKING_STATUS.HOLDING,

          // ==================================================
          // HOLDING
          // ==================================================

          expiresAt:
            savedBooking.expiresAt ||
            null,

          expiresAtTimestamp:
            savedBooking.expiresAt
              ? new Date(
                  savedBooking.expiresAt
                ).getTime()
              : null,

          holdingMinutes:
            savedBooking.expiresAt
              ? Math.max(
                  0,
                  Math.ceil(
                    (
                      new Date(
                        savedBooking.expiresAt
                      ).getTime() -
                      Date.now()
                    ) / 60000
                  )
                )
              : 0,

          // ==================================================
          // PAYMENT
          // ==================================================

          transferContent
        }
      });
  } catch (error) {
    request.log.error(
      error,
      'Lỗi tạo booking'
    );

    if (error?.code === 'SLOT_UNAVAILABLE') {
      return reply
        .code(409)
        .send({
          success: false,
          message: error.message
        });
    }

    // ========================================================
    // DUPLICATE KEY
    // ========================================================

    if (
      error?.code === 11000
    ) {
      return reply
        .code(409)
        .send({
          success: false,
          message:
            'Khung giờ vừa được người khác đặt. Vui lòng chọn khung giờ khác.'
        });
    }

    // ========================================================
    // GENERAL ERROR
    // ========================================================

    return reply
      .code(500)
      .send({
        success: false,
        message:
          error?.message ||
          'Không thể tạo booking.'
      });
  }
}

// ============================================================
// GET HOLDING STATUS
// ============================================================

async function getBookingHoldingStatus(
  request,
  reply
) {
  try {
    const userId =
      getUserId(request);

    const identifier =
      String(
        request.params.id || ''
      )
        .trim()
        .toUpperCase();

    if (!userId) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Vui lòng đăng nhập.'
        });
    }

    if (
      !isValidBookingCode(
        identifier
      ) &&
      !isValidBookingId(
        identifier
      )
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Booking identifier không hợp lệ. Dùng BKCxxxxx hoặc _id dạng BKxxx.'
        });
    }

    // ========================================================
    // FIND BOOKING + CUSTOMER
    // ========================================================

    const booking =
      await findCustomerBooking(
        identifier,
        userId,
        {
          lean: true
        }
      );

    if (!booking) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy booking hoặc booking không thuộc tài khoản hiện tại.'
        });
    }

    // ========================================================
    // NOT HOLDING
    // ========================================================

    if (
      booking.status !==
      BOOKING_STATUS.HOLDING
    ) {
      return reply.send({
        success: true,

        data: {
          bookingId:
            String(
              booking._id
            ),

          bookingCode:
            booking.bookingCode,

          customer:
            booking.customer,

          status:
            booking.status,

          paymentStatus:
            booking.payment?.status ||
            null,

          date:
            booking.date,

          remainingSeconds:
            0,

          expiresAt:
            booking.expiresAt ||
            null
        }
      });
    }

    // ========================================================
    // REMAINING TIME
    // ========================================================

    const expiresAt =
      booking.expiresAt
        ? new Date(
            booking.expiresAt
          ).getTime()
        : 0;

    const remainingSeconds =
      Math.max(
        0,
        Math.floor(
          (
            expiresAt -
            Date.now()
          ) / 1000
        )
      );

    // ========================================================
    // EXPIRED
    // ========================================================

    if (
      remainingSeconds <= 0
    ) {
      try {
        await bookingLockService
          .cancelHoldingBooking(
            booking.bookingCode,
            String(userId)
          );
      } catch (error) {
        request.log.warn(
          error,
          'Không thể tự động huỷ booking hết hạn'
        );
      }

      return reply.send({
        success: true,

        data: {
          bookingId:
            String(
              booking._id
            ),

          bookingCode:
            booking.bookingCode,

          customer:
            booking.customer,

          status:
            BOOKING_STATUS.CANCELLED,

          paymentStatus:
            BOOKING_STATUS.CANCELLED,

          date:
            booking.date,

          remainingSeconds:
            0,

          expiresAt:
            null
        }
      });
    }

    // ========================================================
    // ACTIVE HOLDING
    // ========================================================

    return reply.send({
      success: true,

      data: {
        bookingId:
          String(
            booking._id
          ),

        bookingCode:
          booking.bookingCode,

        customer:
          booking.customer,

        status:
          booking.status,

        paymentStatus:
          booking.payment?.status ||
          null,

        date:
          booking.date,

        remainingSeconds,

        expiresAt:
          booking.expiresAt
      }
    });
  } catch (error) {
    request.log.error(
      error,
      'Lỗi kiểm tra holding'
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể kiểm tra thời gian giữ sân.'
      });
  }
}

// ============================================================
// CANCEL BOOKING
// ============================================================

async function cancelBooking(
  request,
  reply
) {
  try {
    const userId =
      getUserId(request);

    const identifier =
      String(
        request.params.id || ''
      )
        .trim()
        .toUpperCase();

    if (!userId) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Vui lòng đăng nhập.'
        });
    }

    if (
      !isValidBookingCode(
        identifier
      ) &&
      !isValidBookingId(
        identifier
      )
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Booking identifier không hợp lệ. Dùng BKCxxxxx hoặc _id dạng BKxxx.'
        });
    }

    // ========================================================
    // FIND BOOKING + CUSTOMER
    // ========================================================

    const booking =
      await findCustomerBooking(
        identifier,
        userId,
        {
          lean: false
        }
      );

    if (!booking) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy booking hoặc booking không thuộc tài khoản hiện tại.'
        });
    }

    // ========================================================
    // CHECK STATUS
    // ========================================================

    if (
      booking.status !==
      BOOKING_STATUS.HOLDING
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Booking này không còn ở trạng thái giữ sân.'
        });
    }

    // ========================================================
    // CANCEL
    // ========================================================

    await bookingLockService
      .cancelHoldingBooking(
        booking.bookingCode,
        String(userId)
      );

    return reply.send({
      success: true,

      message:
        'Đã huỷ giữ sân.',

      bookingId:
        String(
          booking._id
        ),

      bookingCode:
        booking.bookingCode,

      customer:
        booking.customer,

      status:
        BOOKING_STATUS.CANCELLED,

      paymentStatus:
        BOOKING_STATUS.CANCELLED
    });
  } catch (error) {
    request.log.error(
      error,
      'Lỗi huỷ booking'
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          error?.message ||
          'Không thể huỷ booking.'
      });
  }
}

// ============================================================
// EXPORT
// ============================================================

module.exports = {
  renderBookingDetail,
  getBookingSlots,
  createBooking,
  getBookingHoldingStatus,
  cancelBooking
};