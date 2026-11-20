const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const Yard = require('../models/yard.model.js');
const SubField = require('../models/sub-fields.model.js');
const Category = require('../models/category.model.js');
const TypeYard = require('../models/type-yards.model.js');
const Area = require('../models/area.model.js');
const OwnerCategory = require('../models/owner-category.model.js');

/* =========================================================
 * CONFIG
 * ========================================================= */

const UPLOAD_DIR = path.resolve(
  __dirname,
  '../public/uploads/yards'
);

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp'
]);

console.log('========================================');
console.log('YARD UPLOAD DIRECTORY');
console.log(UPLOAD_DIR);
console.log('========================================');

/* =========================================================
 * COMMON HELPERS
 * ========================================================= */

function getOwnerId(request) {
  return String(
    request?.user?.id ??
    request?.user?.userId ??
    request?.user?._id ??
    ''
  ).trim();
}

function isValidId(id) {
  return Boolean(
    String(id ?? '').trim()
  );
}

function normalizeId(value) {
  return String(value ?? '').trim();
}

function readStringValue(value) {
  return String(value ?? '').trim();
}

function readOptionalString(value) {
  const result = String(value ?? '').trim();

  return result || '';
}

function readOptionalNumber(
  value,
  defaultValue = 0
) {
  if (
    value === undefined ||
    value === null ||
    value === ''
  ) {
    return defaultValue;
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : defaultValue;
}

function readTimeValue(
  value,
  defaultValue = '',
  allow24 = false
) {
  const result = String(value ?? '').trim();

  if (!result) {
    return defaultValue;
  }

  // ========================================================
  // 24:00 chỉ được phép dùng làm GIỜ ĐÓNG CỬA
  // Không được dùng làm giờ mở cửa.
  // ========================================================

  if (allow24 && result === '24:00') {
    return '24:00';
  }

  // ========================================================
  // Định dạng HH:mm
  // ========================================================

  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result)) {
    return null;
  }

  const [hour, minute] = result
    .split(':')
    .map(Number);

  // ========================================================
  // Chỉ cho phép mốc 30 phút
  //
  // 00
  // 30
  // ========================================================

  if (minute !== 0 && minute !== 30) {
    return null;
  }

  return result;
}
function timeToMinutes(
  value,
  allow24 = false
) {
  const time = String(value ?? '').trim();

  if (allow24 && time === '24:00') {
    return 24 * 60;
  }

  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return null;
  }

  const [hour, minute] = time
    .split(':')
    .map(Number);

  return (
    hour * 60 +
    minute
  );
}
function validateYardOperatingTime(
  openingTime,
  closingTime
) {
  const openMinutes =
    timeToMinutes(
      openingTime,
      false
    );

  const closeMinutes =
    timeToMinutes(
      closingTime,
      true
    );

  // ========================================================
  // Kiểm tra giờ mở
  // ========================================================

  if (openMinutes === null) {
    return {
      valid: false,
      message:
        'Giờ mở cửa không hợp lệ. Giờ mở cửa phải từ 00:00 đến 23:30 và theo mốc 30 phút.'
    };
  }

  // ========================================================
  // Kiểm tra giờ đóng
  // ========================================================

  if (closeMinutes === null) {
    return {
      valid: false,
      message:
        'Giờ đóng cửa không hợp lệ. Giờ đóng cửa phải từ 00:30 đến 24:00 và theo mốc 30 phút.'
    };
  }

  // ========================================================
  // Không cho phép mở cửa bằng hoặc sau giờ đóng cửa
  // ========================================================

  if (closeMinutes <= openMinutes) {
    return {
      valid: false,
      message:
        'Giờ đóng cửa phải lớn hơn giờ mở cửa.'
    };
  }

  return {
    valid: true
  };
}
/* =========================================================
 * ID GENERATORS
 * ========================================================= */

async function generateYardCode() {
  const yards = await Yard.find(
    {
      _id: /^SAN\d+$/
    },
    {
      _id: 1
    }
  )
    .lean()
    .exec();

  let maxNumber = 0;

  for (const yard of yards) {
    const match = String(
      yard._id || ''
    ).match(/^SAN(\d+)$/);

    if (!match) {
      continue;
    }

    const number = Number(match[1]);

    if (
      Number.isFinite(number) &&
      number > maxNumber
    ) {
      maxNumber = number;
    }
  }

  return `SAN${String(
    maxNumber + 1
  ).padStart(3, '0')}`;
}

async function generateSubFieldCodes(count) {
  if (
    !Number.isInteger(count) ||
    count <= 0
  ) {
    return [];
  }

  const subFields = await SubField.find(
    {
      _id: /^SF\d+$/
    },
    {
      _id: 1
    }
  )
    .lean()
    .exec();

  let maxNumber = 0;

  for (const subField of subFields) {
    const match = String(
      subField._id || ''
    ).match(/^SF(\d+)$/);

    if (!match) {
      continue;
    }

    const number = Number(match[1]);

    if (
      Number.isFinite(number) &&
      number > maxNumber
    ) {
      maxNumber = number;
    }
  }

  const result = [];

  for (
    let index = 1;
    index <= count;
    index++
  ) {
    result.push(
      `SF${String(
        maxNumber + index
      ).padStart(3, '0')}`
    );
  }

  return result;
}

/* =========================================================
 * FILE HELPERS
 * ========================================================= */

async function ensureUploadDir() {
  await fs.promises.mkdir(
    UPLOAD_DIR,
    {
      recursive: true
    }
  );
}

function getSafeExtension(
  filename = ''
) {
  const extension = path
    .extname(filename)
    .toLowerCase();

  const allowed = [
    '.jpg',
    '.jpeg',
    '.png',
    '.webp'
  ];

  return allowed.includes(extension)
    ? extension
    : '.jpg';
}
function isEmptyUploadedFile(file) {
  if (!file) {
    return true;
  }

  const filename = String(
    file.filename ||
    file.name ||
    ''
  ).trim();

  const fieldname = String(
    file.fieldname ||
    ''
  ).trim();

  const buffer =
    Buffer.isBuffer(file.buffer)
      ? file.buffer
      : null;

  /*
   * Input file không chọn file mới.
   *
   * Ví dụ:
   * filename = ""
   * buffer.length = 0
   */
  if (!filename && (!buffer || buffer.length === 0)) {
    return true;
  }

  /*
   * Một số browser gửi:
   *
   * filename = ""
   * mimetype = application/octet-stream
   *
   * Đây cũng được xem là không có file.
   */
  if (
    fieldname &&
    !filename &&
    (!buffer || buffer.length === 0)
  ) {
    return true;
  }

  return false;
}

function validateUploadedImageFile(file) {
  if (!file) {
    return {
      valid: false,
      empty: true
    };
  }

  if (isEmptyUploadedFile(file)) {
    return {
      valid: false,
      empty: true
    };
  }

  const filename = String(
    file.filename ||
    file.name ||
    ''
  ).trim();

  const mimetype = String(
    file.mimetype ||
    file.type ||
    ''
  )
    .trim()
    .toLowerCase();

  const extension =
    path
      .extname(filename)
      .toLowerCase();

  /*
   * Không có tên file thực tế
   */
  if (!filename) {
    return {
      valid: false,
      empty: true
    };
  }

  /*
   * Kiểm tra extension
   */
  if (
    !ALLOWED_IMAGE_EXTENSIONS.has(
      extension
    )
  ) {
    return {
      valid: false,
      empty: false,
      message:
        `File "${filename}" không đúng định dạng. ` +
        'Chỉ chấp nhận JPG, JPEG, PNG hoặc WEBP.'
    };
  }

  /*
   * Nếu browser gửi MIME thì kiểm tra.
   *
   * Một số môi trường có thể không gửi MIME,
   * khi đó extension vẫn được dùng để xác định.
   */
  if (
    mimetype &&
    !ALLOWED_IMAGE_TYPES.has(mimetype)
  ) {
    return {
      valid: false,
      empty: false,
      message:
        `File "${filename}" không đúng định dạng. ` +
        'Chỉ chấp nhận JPG, JPEG, PNG hoặc WEBP.'
    };
  }

  return {
    valid: true,
    empty: false
  };
}
async function saveUploadedFile(file) {
  /*
   * Không có file
   */
  if (!file) {
    return '';
  }

  /*
   * Input file rỗng:
   *
   * Người dùng không chọn ảnh mới.
   *
   * Không được báo lỗi.
   */
  if (isEmptyUploadedFile(file)) {
    return '';
  }

  /*
   * Validate ảnh
   */
  const validation =
    validateUploadedImageFile(file);

  if (!validation.valid) {
    if (validation.empty) {
      return '';
    }

    throw new Error(
      validation.message ||
      'Ảnh tải lên không đúng định dạng.'
    );
  }

  /*
   * Đảm bảo thư mục upload tồn tại
   */
  await ensureUploadDir();

  let buffer = null;

  /*
   * Trường hợp collectMultipartData()
   * đã đọc thành Buffer.
   */
  if (
    Buffer.isBuffer(file.buffer)
  ) {
    buffer = file.buffer;
  }

  /*
   * Tương thích với multipart file
   * có toBuffer().
   */
  else if (
    typeof file.toBuffer === 'function'
  ) {
    buffer =
      await file.toBuffer();
  }

  /*
   * Trường hợp stream trực tiếp.
   */
  else if (
    file.file
  ) {
    const chunks = [];
    let totalSize = 0;

    for await (
      const chunk of file.file
    ) {
      totalSize += chunk.length;

      if (
        totalSize > MAX_IMAGE_SIZE
      ) {
        throw new Error(
          'Ảnh tải lên không được vượt quá 10MB.'
        );
      }

      chunks.push(chunk);
    }

    buffer =
      Buffer.concat(chunks);
  }

  /*
   * Không có dữ liệu thực tế
   */
  if (
    !buffer ||
    buffer.length === 0
  ) {
    return '';
  }

  /*
   * Kiểm tra dung lượng
   */
  if (
    buffer.length > MAX_IMAGE_SIZE
  ) {
    throw new Error(
      'Ảnh tải lên không được vượt quá 10MB.'
    );
  }

  /*
   * Lấy extension từ tên file
   */
  const extension =
    getSafeExtension(
      file.filename
    );

  /*
   * Tạo tên file mới
   */
  const filename =
    `${Date.now()}-${crypto
      .randomBytes(8)
      .toString('hex')}${extension}`;

  const absolutePath =
    path.join(
      UPLOAD_DIR,
      filename
    );

  /*
   * Ghi file
   */
  await fs.promises.writeFile(
    absolutePath,
    buffer
  );

  /*
   * Kiểm tra file sau khi ghi
   */
  const stat =
    await fs.promises.stat(
      absolutePath
    );

  if (
    stat.size > MAX_IMAGE_SIZE
  ) {
    await fs.promises.unlink(
      absolutePath
    ).catch(() => {});

    throw new Error(
      'Ảnh tải lên không được vượt quá 10MB.'
    );
  }

  const url =
    `/uploads/yards/${filename}`;

  console.log(
    'IMAGE SAVED:',
    absolutePath
  );

  console.log(
    'IMAGE URL:',
    url
  );

  return url;
}

async function deleteUploadedFile(
  fileUrl
) {
  if (!fileUrl) {
    return;
  }

  try {
    const cleanUrl =
      String(fileUrl)
        .split('?')[0]
        .trim();

    if (
      !cleanUrl.startsWith(
        '/uploads/yards/'
      )
    ) {
      return;
    }

    const filename =
      path.basename(
        cleanUrl
      );

    if (!filename) {
      return;
    }

    const absolutePath =
      path.join(
        UPLOAD_DIR,
        filename
      );

    await fs.promises.unlink(
      absolutePath
    );

    console.log(
      'IMAGE DELETED:',
      absolutePath
    );
  } catch (error) {
    if (
      error.code !== 'ENOENT'
    ) {
      console.error(
        'DELETE IMAGE ERROR:',
        error
      );
    }
  }
}

async function cleanupUploadedFiles(
  files = []
) {
  for (const file of files) {
    await deleteUploadedFile(
      file
    );
  }
}

/* =========================================================
 * MULTIPART
 * ========================================================= */

async function collectMultipartData(request) {
  const fields = {};
  const files = [];

  /*
   * Không phải multipart
   */
  if (
    !request.isMultipart ||
    !request.isMultipart()
  ) {
    return {
      fields: request.body || {},
      files
    };
  }

  const parts =
    request.parts();

  for await (
    const part of parts
  ) {
    /*
     * =====================================================
     * FILE
     * =====================================================
     */
    if (
      part.type === 'file'
    ) {
      const buffer =
        await part.toBuffer();

      /*
       * File không được chọn.
       *
       * Browser có thể vẫn gửi file part:
       *
       * filename = ""
       * buffer.length = 0
       *
       * Không đưa file rỗng vào files.
       */
      const filename =
        String(
          part.filename || ''
        ).trim();

      if (
        !filename &&
        buffer.length === 0
      ) {
        continue;
      }

      /*
       * Kiểm tra dung lượng
       */
      if (
        buffer.length >
        MAX_IMAGE_SIZE
      ) {
        throw new Error(
          `Ảnh "${filename || part.fieldname}" không được vượt quá 10MB.`
        );
      }

      const fileData = {
        fieldname:
          part.fieldname,

        filename,

        mimetype:
          String(
            part.mimetype || ''
          )
            .trim()
            .toLowerCase(),

        encoding:
          part.encoding || '',

        buffer
      };

      files.push(
        fileData
      );

      /*
       * Đưa file vào fields để tương thích
       * với code cũ.
       */
      const fieldName =
        part.fieldname;

      if (
        fields[fieldName] ===
        undefined
      ) {
        fields[fieldName] =
          fileData;
      } else if (
        Array.isArray(
          fields[fieldName]
        )
      ) {
        fields[fieldName].push(
          fileData
        );
      } else {
        fields[fieldName] = [
          fields[fieldName],
          fileData
        ];
      }
    }

    /*
     * =====================================================
     * TEXT FIELD
     * =====================================================
     */
    else {
      fields[part.fieldname] =
        part.value;
    }
  }

  return {
    fields,
    files
  };
}
/* =========================================================
 * SUB FIELD PARSER
 * ========================================================= */

function parseSubFields(
  fields
) {
  let rawSubFields =
    fields.subFields ??
    fields.sub_fields ??
    fields.subfields;

  if (
    rawSubFields === undefined ||
    rawSubFields === null ||
    rawSubFields === ''
  ) {
    return [];
  }

  if (
    typeof rawSubFields ===
    'string'
  ) {
    try {
      rawSubFields =
        JSON.parse(
          rawSubFields
        );
    } catch {
      throw new Error(
        'Danh sách sân con không đúng định dạng JSON.'
      );
    }
  }

  if (
    !Array.isArray(
      rawSubFields
    )
  ) {
    throw new Error(
      'Danh sách sân con phải là một mảng.'
    );
  }

  return rawSubFields.map(
    (item) => ({
      _id: normalizeId(
        item?._id ??
        item?.id ??
        item?.subFieldId
      ),

      name: readStringValue(
        item?.name ??
        item?.subFieldName
      ),

      typeYardId:
        readStringValue(
          item?.typeYardId ??
          item?.type_yard_id ??
          item?.yardTypeId
        ),

      status:
        item?.status ===
        'inactive'
          ? 'inactive'
          : 'active'
    })
  );
}

/* =========================================================
 * CATEGORY VALIDATION
 * ========================================================= */

async function validateOwnerCategory(
  ownerId,
  categoryId
) {
  const ownerCategory =
    await OwnerCategory.findOne({
      ownerId,
      categoryId
    })
      .lean()
      .exec();

  return Boolean(
    ownerCategory
  );
}

async function validateCategory(
  ownerId,
  categoryId
) {
  if (!categoryId) {
    return false;
  }

  const allowed =
    await validateOwnerCategory(
      ownerId,
      categoryId
    );

  if (!allowed) {
    return false;
  }

  const category =
    await Category.findOne({
      _id: categoryId,
      status: 'active'
    })
      .lean()
      .exec();

  return Boolean(
    category
  );
}

/* =========================================================
 * TYPE YARD VALIDATION
 * ========================================================= */

async function validateSubFieldTypeYards(
  categoryId,
  subFields
) {
  if (
    !Array.isArray(
      subFields
    )
  ) {
    throw new Error(
      'Danh sách sân con không hợp lệ.'
    );
  }

  if (
    subFields.length === 0
  ) {
    throw new Error(
      'Vui lòng thêm ít nhất một sân con.'
    );
  }

  const typeYardIds = [
    ...new Set(
      subFields
        .map(
          item =>
            readStringValue(
              item.typeYardId
            )
        )
        .filter(Boolean)
    )
  ];

  if (
    typeYardIds.length === 0
  ) {
    throw new Error(
      'Mỗi sân con phải có loại sân.'
    );
  }

  const typeYards =
    await TypeYard.find({
      _id: {
        $in:
          typeYardIds
      },

      categoryId,

      status: 'active'
    })
      .lean()
      .exec();

  const validIds =
    new Set(
      typeYards.map(
        item =>
          String(
            item._id
          )
      )
    );

  for (
    const typeYardId
    of typeYardIds
  ) {
    if (
      !validIds.has(
        typeYardId
      )
    ) {
      throw new Error(
        `Loại sân ${typeYardId} không thuộc danh mục đã chọn hoặc đang ngừng hoạt động.`
      );
    }
  }
}

/* =========================================================
 * GET CATEGORIES
 * ========================================================= */

async function getOwnerCategories(
  request,
  reply
) {
  try {
    const ownerId =
      getOwnerId(request);

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    const ownerCategories =
      await OwnerCategory.find({
        ownerId
      })
        .lean()
        .exec();

    const categoryIds =
      ownerCategories.map(
        item =>
          String(
            item.categoryId
          )
      );

    if (
      categoryIds.length === 0
    ) {
      return reply
        .code(200)
        .send({
          success: true,
          data: []
        });
    }

    const categories =
      await Category.find({
        _id: {
          $in:
            categoryIds
        },

        status: 'active'
      })
        .sort({
          name: 1
        })
        .lean()
        .exec();

    return reply
      .code(200)
      .send({
        success: true,
        data: categories
      });
  } catch (error) {
    console.error(
      'GET OWNER CATEGORIES ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể tải danh mục sân.'
      });
  }
}

/* =========================================================
 * GET TYPE YARDS
 * ========================================================= */

async function getOwnerTypeYards(
  request,
  reply
) {
  try {
    const ownerId =
      getOwnerId(request);

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    const categoryId =
      readStringValue(
        request.query?.categoryId
      );

    if (!categoryId) {
      return reply
        .code(200)
        .send({
          success: true,
          data: []
        });
    }

    const allowed =
      await validateCategory(
        ownerId,
        categoryId
      );

    if (!allowed) {
      return reply
        .code(403)
        .send({
          success: false,
          message:
            'Bạn không được phép sử dụng danh mục sân này.'
        });
    }

    const typeYards =
      await TypeYard.find({
        categoryId,
        status: 'active'
      })
        .sort({
          name: 1
        })
        .lean()
        .exec();

    return reply
      .code(200)
      .send({
        success: true,
        data: typeYards
      });
  } catch (error) {
    console.error(
      'GET OWNER TYPE YARDS ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể tải loại sân.'
      });
  }
}

/* =========================================================
 * GET AREAS
 * ========================================================= */

async function getOwnerAreas(
  request,
  reply
) {
  try {
    const areas =
      await Area.find(
        {},
        {
          _id: 1,
          city: 1
        }
      )
        .sort({
          city: 1
        })
        .lean()
        .exec();

    return reply
      .code(200)
      .send({
        success: true,
        data: areas
      });
  } catch (error) {
    console.error(
      'GET OWNER AREAS ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể tải danh sách thành phố.'
      });
  }
}

/* =========================================================
 * ATTACH SUBFIELDS
 * ========================================================= */

async function attachSubFields(
  yards
) {
  if (
    !Array.isArray(yards) ||
    yards.length === 0
  ) {
    return yards;
  }

  const yardIds =
    yards.map(
      yard =>
        String(
          yard._id
        )
    );

  const subFields =
    await SubField.find({
      yardId: {
        $in:
          yardIds
      }
    })
      .sort({
        name: 1
      })
      .lean()
      .exec();

  const grouped =
    new Map();

  for (
    const subField
    of subFields
  ) {
    const yardId =
      String(
        subField.yardId
      );

    if (
      !grouped.has(
        yardId
      )
    ) {
      grouped.set(
        yardId,
        []
      );
    }

    grouped
      .get(yardId)
      .push(subField);
  }

  return yards.map(
    yard => ({
      ...yard,

      subFields:
        grouped.get(
          String(
            yard._id
          )
        ) || []
    })
  );
}


/* =========================================================
 * ATTACH AREA
 * ========================================================= */

async function attachAreas(yards) {
  if (!Array.isArray(yards) || yards.length === 0) {
    return yards;
  }

  const areaIds = [
    ...new Set(
      yards
        .map(yard => String(yard.areaId || '').trim())
        .filter(Boolean)
    )
  ];

  if (areaIds.length === 0) {
    return yards.map(yard => ({
      ...yard,
      areaName: 'Chưa xác định'
    }));
  }

  const areas = await Area.find({
    _id: {
      $in: areaIds
    }
  })
    .select('_id city')
    .lean()
    .exec();

  const areaMap = new Map(
    areas.map(area => [
      String(area._id),
      area.city
    ])
  );

  return yards.map(yard => ({
    ...yard,

    areaName:
      areaMap.get(
        String(yard.areaId || '')
      ) || 'Chưa xác định'
  }));
}

/* =========================================================
 * GET OWNER FIELDS PAGE
 * ========================================================= */

/* =========================================================
 * GET OWNER FIELDS PAGE
 * ========================================================= */

async function getOwnerFields(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!isValidId(ownerId)) {
      return reply
        .code(401)
        .send({
          success: false,
          message: 'Không xác định được chủ sân.'
        });
    }

    let yards = await Yard.find({
      ownerId
    })
      .sort({
        createdAt: -1
      })
      .lean()
      .exec();

    /*
     * Gắn danh sách sân con
     */
    yards = await attachSubFields(yards);

    /*
     * Gắn tên khu vực từ Area.city
     *
     * yard.areaId = "KV002"
     *
     * areas:
     * {
     *   _id: "KV002",
     *   city: "Hồ Chí Minh"
     * }
     *
     * => yard.areaName = "Hồ Chí Minh"
     */
    yards = await attachAreas(yards);

    /*
     * Thống kê
     */
    const statistics = {
      totalFields: yards.length,

      activeFields: yards.filter(
        yard => yard.status === 'active'
      ).length,

      inactiveFields: yards.filter(
        yard => yard.status === 'inactive'
      ).length
    };

    return reply.view(
      'owner-fields.pug',
      {
        title: 'Quản lý cơ sở sân',

        yards,

        statistics,

        user: request.user
      }
    );

  } catch (error) {
    console.error(
      'GET OWNER FIELDS ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể tải danh sách cơ sở sân.'
      });
  }
}

/* =========================================================
 * GET OWNER FIELDS API
 * ========================================================= */

/* =========================================================
 * GET OWNER FIELDS API
 * ========================================================= */

async function getOwnerFieldsApi(request, reply) {
  try {
    const ownerId = getOwnerId(request);

    if (!isValidId(ownerId)) {
      return reply
        .code(401)
        .send({
          success: false,
          message: 'Không xác định được chủ sân.'
        });
    }

    let yards = await Yard.find({
      ownerId
    })
      .sort({
        createdAt: -1
      })
      .lean()
      .exec();

    /*
     * Gắn sân con
     */
    yards = await attachSubFields(yards);

    /*
     * Gắn tên khu vực
     */
    yards = await attachAreas(yards);

    return reply
      .code(200)
      .send({
        success: true,
        data: yards
      });

  } catch (error) {
    console.error(
      'GET OWNER FIELDS API ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể tải danh sách cơ sở sân.'
      });
  }
}

/* =========================================================
 * SHOW CREATE PAGE
 * ========================================================= */

async function showCreateField(
  request,
  reply
) {
  try {
    const ownerId =
      getOwnerId(request);

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    return reply.view(
      'owner-field-create.pug',
      {
        title:
          'Thêm cơ sở sân',

        user:
          request.user
      }
    );
  } catch (error) {
    console.error(
      'SHOW CREATE FIELD ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể mở trang thêm cơ sở sân.'
      });
  }
}

/* =========================================================
 * CREATE FIELD
 * ========================================================= */

async function createField(
  request,
  reply
) {
  const uploadedFiles = [];

  try {
    const ownerId =
      getOwnerId(request);

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    const {
      fields,
      files
    } =
      await collectMultipartData(
        request
      );

    const name =
      readStringValue(
        fields.name
      );

    const categoryId =
      readStringValue(
        fields.categoryId
      );

    const areaId =
      readStringValue(
        fields.areaId
      );

    const location =
      readStringValue(
        fields.location
      );

    const description =
      readOptionalString(
        fields.description
      );

    const priceMorning =
      readOptionalNumber(
        fields.priceMorning,
        0
      );

    const priceEvening =
      readOptionalNumber(
        fields.priceEvening,
        0
      );

    const openingTime =
  readTimeValue(
    fields.openingTime,
    '06:00',
    false
  );

const closingTime =
  readTimeValue(
    fields.closingTime,
    '23:00',
    true
  );

    const status =
      readStringValue(
        fields.status
      ) === 'inactive'
        ? 'inactive'
        : 'active';

    /* -----------------------------------------------------
     * BASIC VALIDATION
     * ----------------------------------------------------- */

    if (!name) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng nhập tên cơ sở sân.'
        });
    }

    if (!categoryId) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng chọn danh mục sân.'
        });
    }

    if (!areaId) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng chọn thành phố.'
        });
    }

    if (!location) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng nhập địa chỉ.'
        });
    }

    if (
      !Number.isFinite(
        priceMorning
      ) ||
      priceMorning < 0
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Giá buổi sáng không hợp lệ.'
        });
    }

    if (
      !Number.isFinite(
        priceEvening
      ) ||
      priceEvening < 0
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Giá buổi tối không hợp lệ.'
        });
    }

    const timeValidation =
  validateYardOperatingTime(
    openingTime,
    closingTime
  );

if (!timeValidation.valid) {
  return reply
    .code(400)
    .send({
      success: false,
      message:
        timeValidation.message
    });
}

    /* -----------------------------------------------------
     * CATEGORY
     * ----------------------------------------------------- */

    const categoryValid =
      await validateCategory(
        ownerId,
        categoryId
      );

    if (!categoryValid) {
      return reply
        .code(403)
        .send({
          success: false,
          message:
            'Bạn không được phép sử dụng danh mục sân này.'
        });
    }

    /* -----------------------------------------------------
     * AREA
     * ----------------------------------------------------- */

    const area =
      await Area.findOne({
        _id: areaId
      })
        .lean()
        .exec();

    if (!area) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Thành phố không tồn tại.'
        });
    }

    /* -----------------------------------------------------
     * SUBFIELDS
     * ----------------------------------------------------- */

    let subFields =
      parseSubFields(
        fields
      );

    if (
      subFields.length === 0
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng thêm ít nhất một sân con.'
        });
    }

    const invalidName =
      subFields.find(
        item =>
          !item.name
      );

    if (invalidName) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Tên sân con không được để trống.'
        });
    }

    await validateSubFieldTypeYards(
      categoryId,
      subFields
    );

    const generatedIds =
      await generateSubFieldCodes(
        subFields.length
      );

    const usedIds =
      new Set();

    subFields =
      subFields.map(
        (item, index) => {
          let id =
            normalizeId(
              item._id
            );

          if (
            !id ||
            usedIds.has(id)
          ) {
            id =
              generatedIds[index];
          }

          usedIds.add(id);

          return {
            _id: id,

            name:
              readStringValue(
                item.name
              ),

            typeYardId:
              readStringValue(
                item.typeYardId
              ),

            status:
              item.status ===
              'inactive'
                ? 'inactive'
                : 'active'
          };
        }
      );

    /* -----------------------------------------------------
     * YARD ID
     * ----------------------------------------------------- */

    const yardId =
      await generateYardCode();

    /* -----------------------------------------------------
     * MAIN IMAGE
     * ----------------------------------------------------- */

    let image = '';

    const imagePart =
      files.find(
        file =>
          file.fieldname ===
            'image' ||
          file.fieldname ===
            'mainImage'
      );

    if (imagePart) {
      image =
        await saveUploadedFile(
          imagePart
        );

      if (image) {
        uploadedFiles.push(
          image
        );
      }
    }

    /* -----------------------------------------------------
     * SUB IMAGES
     * ----------------------------------------------------- */

    const subImageParts =
      files.filter(
        file =>
          file.fieldname ===
            'subImages' ||
          file.fieldname ===
            'subImages[]' ||
          file.fieldname ===
            'images'
      );

    const subImages = [];

    for (
      const file
      of subImageParts
    ) {
      const url =
        await saveUploadedFile(
          file
        );

      if (url) {
        subImages.push(
          url
        );

        uploadedFiles.push(
          url
        );
      }
    }

    /* -----------------------------------------------------
     * CREATE YARD
     * ----------------------------------------------------- */

    const now =
      new Date();

    const yard =
      new Yard({
        _id: yardId,

        name,

        ownerId,

        categoryId,

        areaId,

        location,

        priceMorning,

        priceEvening,

        openingTime,

        closingTime,

        description,

        image,

        subImages,

        status,

        createdAt: now,

        updatedAt: now
      });

    await yard.save();

    /* -----------------------------------------------------
     * CREATE SUBFIELDS
     * ----------------------------------------------------- */

    const subFieldDocuments =
      subFields.map(
        item => ({
          _id:
            item._id,

          yardId:
            yardId,

          name:
            item.name,

          typeYardId:
            item.typeYardId,

          status:
            item.status,

          createdAt:
            now,

          updatedAt:
            now
        })
      );

    await SubField.insertMany(
      subFieldDocuments
    );

    return reply
      .code(201)
      .send({
        success: true,

        message:
          'Tạo cơ sở sân thành công.',

        data: {
          ...yard.toObject(),

          subFields:
            subFieldDocuments
        }
      });
  } catch (error) {
    console.error(
      'CREATE FIELD ERROR:',
      error
    );

    await cleanupUploadedFiles(
      uploadedFiles
    );

    if (
      error?.code === 11000
    ) {
      return reply
        .code(409)
        .send({
          success: false,
          message:
            'Mã cơ sở sân hoặc mã sân con đã tồn tại.'
        });
    }

    if (
      error?.name ===
      'ValidationError'
    ) {
      const messages =
        Object.values(
          error.errors || {}
        )
          .map(
            item =>
              item.message
          )
          .join('\n');

      return reply
        .code(400)
        .send({
          success: false,
          message:
            messages ||
            'Dữ liệu cơ sở sân không hợp lệ.'
        });
    }

    return reply
      .code(500)
      .send({
        success: false,
        message:
          error?.message ||
          'Không thể tạo cơ sở sân.'
      });
  }
}

/* =========================================================
 * SHOW EDIT PAGE
 * ========================================================= */

async function showEditField(
  request,
  reply
) {
  try {
    const ownerId =
      getOwnerId(request);

    const id =
      normalizeId(
        request.params?.id
      );

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    if (!isValidId(id)) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Mã cơ sở sân không hợp lệ.'
        });
    }

    const yard =
      await Yard.findOne({
        _id: id,
        ownerId
      })
        .lean()
        .exec();

    if (!yard) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy cơ sở sân.'
        });
    }

    const subFields =
      await SubField.find({
        yardId: id
      })
        .sort({
          name: 1
        })
        .lean()
        .exec();

    return reply.view(
      'owner-field-edit.pug',
      {
        title:
          'Chỉnh sửa cơ sở sân',

        yard: {
          ...yard,

          subFields
        },

        user:
          request.user
      }
    );
  } catch (error) {
    console.error(
      'SHOW EDIT FIELD ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể mở trang chỉnh sửa.'
      });
  }
}

/* =========================================================
 * UPDATE FIELD
 * ========================================================= */

async function updateField(
  request,
  reply
) {
  const newlyUploadedFiles = [];

  try {
    const ownerId =
      getOwnerId(request);

    const yardId =
      normalizeId(
        request.params?.id
      );

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    if (
      !isValidId(yardId)
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Mã cơ sở sân không hợp lệ.'
        });
    }

    const yard =
      await Yard.findOne({
        _id: yardId,
        ownerId
      }).exec();

    if (!yard) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy cơ sở sân.'
        });
    }

    const {
      fields,
      files
    } =
      await collectMultipartData(
        request
      );

    /* -----------------------------------------------------
     * BASIC DATA
     * ----------------------------------------------------- */

    const name =
      readStringValue(
        fields.name ??
        yard.name
      );

    const categoryId =
      readStringValue(
        fields.categoryId ??
        yard.categoryId
      );

    const areaId =
      readStringValue(
        fields.areaId ??
        yard.areaId
      );

    const location =
      readStringValue(
        fields.location ??
        yard.location
      );

    const description =
      fields.description !==
      undefined
        ? readOptionalString(
            fields.description
          )
        : (
            yard.description ||
            ''
          );

    const priceMorning =
      readOptionalNumber(
        fields.priceMorning,
        yard.priceMorning || 0
      );

    const priceEvening =
      readOptionalNumber(
        fields.priceEvening,
        yard.priceEvening || 0
      );

   const openingTime =
  fields.openingTime !== undefined
    ? readTimeValue(
        fields.openingTime,
        yard.openingTime || '06:00',
        false
      )
    : yard.openingTime || '06:00';

const closingTime =
  fields.closingTime !== undefined
    ? readTimeValue(
        fields.closingTime,
        yard.closingTime || '23:00',
        true
      )
    : yard.closingTime || '23:00';

    const status =
      readStringValue(
        fields.status
      ) === 'inactive'
        ? 'inactive'
        : 'active';

    /* -----------------------------------------------------
     * VALIDATION
     * ----------------------------------------------------- */

    if (!name) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng nhập tên cơ sở sân.'
        });
    }

    if (!categoryId) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng chọn danh mục sân.'
        });
    }

    if (!areaId) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng chọn thành phố.'
        });
    }

    if (!location) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Vui lòng nhập địa chỉ.'
        });
    }

    if (
      !Number.isFinite(
        priceMorning
      ) ||
      priceMorning < 0
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Giá buổi sáng không hợp lệ.'
        });
    }

    if (
      !Number.isFinite(
        priceEvening
      ) ||
      priceEvening < 0
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Giá buổi tối không hợp lệ.'
        });
    }

    const timeValidation =
  validateYardOperatingTime(
    openingTime,
    closingTime
  );

if (!timeValidation.valid) {
  return reply
    .code(400)
    .send({
      success: false,
      message:
        timeValidation.message
    });
}
// if (
//       openingTime === null
//     ) {
//       return reply
//         .code(400)
//         .send({
//           success: false,
//           message:
//             'Giờ mở cửa không hợp lệ.'
//         });
//     }

//     if (
//       closingTime === null
//     ) {
//       return reply
//         .code(400)
//         .send({
//           success: false,
//           message:
//             'Giờ đóng cửa không hợp lệ.'
//         });
//     }

    /* -----------------------------------------------------
     * CATEGORY
     * ----------------------------------------------------- */

    const categoryValid =
      await validateCategory(
        ownerId,
        categoryId
      );

    if (!categoryValid) {
      return reply
        .code(403)
        .send({
          success: false,
          message:
            'Bạn không được phép sử dụng danh mục sân này.'
        });
    }

    /* -----------------------------------------------------
     * AREA
     * ----------------------------------------------------- */

    const area =
      await Area.findOne({
        _id: areaId
      })
        .lean()
        .exec();

    if (!area) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Thành phố không tồn tại.'
        });
    }

    /* -----------------------------------------------------
     * EXISTING SUBFIELDS
     * ----------------------------------------------------- */

    const existingSubFields =
      await SubField.find({
        yardId
      })
        .lean()
        .exec();

    const hasSubFieldInput =
      fields.subFields !==
        undefined ||
      fields.sub_fields !==
        undefined ||
      fields.subfields !==
        undefined;

    let subFields;

    if (
      hasSubFieldInput
    ) {
      subFields =
        parseSubFields(
          fields
        );
    } else {
      /*
       * Không gửi subFields thì giữ nguyên.
       */
      subFields =
        existingSubFields.map(
          item => ({
            _id:
              String(
                item._id
              ),

            name:
              item.name,

            typeYardId:
              item.typeYardId,

            status:
              item.status ===
              'inactive'
                ? 'inactive'
                : 'active'
          })
        );
    }

    if (
      subFields.length === 0
    ) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Cơ sở sân phải có ít nhất một sân con.'
        });
    }

    const invalidName =
      subFields.find(
        item =>
          !item.name
      );

    if (invalidName) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Tên sân con không được để trống.'
        });
    }

    await validateSubFieldTypeYards(
      categoryId,
      subFields
    );

    /* -----------------------------------------------------
     * SUBFIELD IDS
     * ----------------------------------------------------- */

    const generatedIds =
      await generateSubFieldCodes(
        subFields.length
      );

    const usedIds =
      new Set();

    subFields =
      subFields.map(
        (item, index) => {
          let id =
            normalizeId(
              item._id
            );

          if (
            !id ||
            usedIds.has(id)
          ) {
            id =
              generatedIds[index];
          }

          usedIds.add(id);

          return {
            _id: id,

            yardId,

            name:
              readStringValue(
                item.name
              ),

            typeYardId:
              readStringValue(
                item.typeYardId
              ),

            status:
              item.status ===
              'inactive'
                ? 'inactive'
                : 'active'
          };
        }
      );

    /* -----------------------------------------------------
     * MAIN IMAGE
     * ----------------------------------------------------- */

    const oldMainImage =
      yard.image || '';

    let image =
      oldMainImage;

    const imagePart =
      files.find(
        file =>
          file.fieldname ===
            'image' ||
          file.fieldname ===
            'mainImage'
      );

    if (imagePart) {
      const newImage =
        await saveUploadedFile(
          imagePart
        );

      if (newImage) {
        image =
          newImage;

        newlyUploadedFiles.push(
          newImage
        );
      }
    }

    /* -----------------------------------------------------
     * SUB IMAGES
     * ----------------------------------------------------- */

    let subImages =
      Array.isArray(
        yard.subImages
      )
        ? [
            ...yard.subImages
          ]
        : [];

    /*
     * Remove sub images nếu frontend gửi.
     */
    let removeSubImages =
      fields.removeSubImages;

    if (
      removeSubImages
    ) {
      if (
        typeof removeSubImages ===
        'string'
      ) {
        try {
          removeSubImages =
            JSON.parse(
              removeSubImages
            );
        } catch {
          removeSubImages =
            removeSubImages
              .split(',')
              .map(
                item =>
                  item.trim()
              )
              .filter(Boolean);
        }
      }

      if (
        Array.isArray(
          removeSubImages
        )
      ) {
        for (
          const imageUrl
          of removeSubImages
        ) {
          subImages =
            subImages.filter(
              item =>
                item !==
                imageUrl
            );
        }
      }
    }

    const subImageParts =
      files.filter(
        file =>
          file.fieldname ===
            'subImages' ||
          file.fieldname ===
            'subImages[]' ||
          file.fieldname ===
            'images'
      );

    for (
      const file
      of subImageParts
    ) {
      const url =
        await saveUploadedFile(
          file
        );

      if (url) {
        subImages.push(
          url
        );

        newlyUploadedFiles.push(
          url
        );
      }
    }

    /* -----------------------------------------------------
     * UPDATE YARD
     * ----------------------------------------------------- */

    yard.name =
      name;

    /*
     * ownerId luôn lấy từ
     * tài khoản đăng nhập.
     */
    yard.ownerId =
      ownerId;

    yard.categoryId =
      categoryId;

    yard.areaId =
      areaId;

    yard.location =
      location;

    yard.priceMorning =
      priceMorning;

    yard.priceEvening =
      priceEvening;

    yard.openingTime =
      openingTime;

    yard.closingTime =
      closingTime;

    yard.description =
      description;

    yard.image =
      image;

    yard.subImages =
      subImages;

    yard.status =
      status;

    yard.updatedAt =
      new Date();

    /*
     * QUAN TRỌNG:
     * Chỉ save MongoDB trước.
     * Không xóa ảnh cũ ở phía trên.
     */
    await yard.save();

    /* -----------------------------------------------------
     * DELETE OLD MAIN IMAGE
     * ----------------------------------------------------- */

    if (
      image !== oldMainImage &&
      oldMainImage
    ) {
      await deleteUploadedFile(
        oldMainImage
      );
    }

    /* -----------------------------------------------------
     * DELETE REMOVED SUB IMAGES
     * ----------------------------------------------------- */

    if (
      Array.isArray(
        removeSubImages
      )
    ) {
      for (
        const imageUrl
        of removeSubImages
      ) {
        await deleteUploadedFile(
          imageUrl
        );
      }
    }

    /* -----------------------------------------------------
     * SYNCHRONIZE SUBFIELDS
     * ----------------------------------------------------- */

    const submittedIds =
      new Set(
        subFields.map(
          item =>
            String(
              item._id
            )
        )
      );

    const deletedSubFields =
      existingSubFields.filter(
        item =>
          !submittedIds.has(
            String(
              item._id
            )
          )
      );

    if (
      deletedSubFields.length >
      0
    ) {
      await SubField.deleteMany({
        yardId,

        _id: {
          $in:
            deletedSubFields.map(
              item =>
                item._id
            )
        }
      }).exec();
    }

    const now =
      new Date();

    const bulkOperations =
      subFields.map(
        item => ({
          updateOne: {
            filter: {
              _id:
                item._id,

              yardId
            },

            update: {
              $set: {
                name:
                  item.name,

                typeYardId:
                  item.typeYardId,

                status:
                  item.status,

                updatedAt:
                  now
              },

              $setOnInsert: {
                _id:
                  item._id,

                yardId,

                createdAt:
                  now
              }
            },

            upsert: true
          }
        })
      );

    if (
      bulkOperations.length
    ) {
      await SubField.bulkWrite(
        bulkOperations
      );
    }

    /* -----------------------------------------------------
     * RESPONSE
     * ----------------------------------------------------- */

    const updatedSubFields =
      await SubField.find({
        yardId
      })
        .sort({
          name: 1
        })
        .lean()
        .exec();

    return reply
      .code(200)
      .send({
        success: true,

        message:
          'Cập nhật cơ sở sân thành công.',

        data: {
          ...yard.toObject(),

          subFields:
            updatedSubFields
        }
      });
  } catch (error) {
    console.error(
      'UPDATE FIELD ERROR:',
      error
    );

    /*
     * Chỉ xóa các ảnh MỚI được upload
     * trong lần request này.
     *
     * Ảnh cũ không bị đụng tới nếu
     * update thất bại.
     */
    await cleanupUploadedFiles(
      newlyUploadedFiles
    );

    if (
      error?.code === 11000
    ) {
      return reply
        .code(409)
        .send({
          success: false,
          message:
            'Mã cơ sở sân hoặc mã sân con đã tồn tại.'
        });
    }

    if (
      error?.name ===
      'ValidationError'
    ) {
      const messages =
        Object.values(
          error.errors || {}
        )
          .map(
            item =>
              item.message
          )
          .join('\n');

      return reply
        .code(400)
        .send({
          success: false,
          message:
            messages ||
            'Dữ liệu cập nhật không hợp lệ.'
        });
    }

    return reply
      .code(500)
      .send({
        success: false,
        message:
          error?.message ||
          'Không thể cập nhật cơ sở sân.'
      });
  }
}

/* =========================================================
 * GET FIELD DETAIL
 * ========================================================= */

async function getFieldDetail(
  request,
  reply
) {
  try {
    const ownerId =
      getOwnerId(request);

    const id =
      normalizeId(
        request.params?.id
      );

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    if (!isValidId(id)) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Mã cơ sở sân không hợp lệ.'
        });
    }

    const yard =
      await Yard.findOne({
        _id: id,
        ownerId
      })
        .lean()
        .exec();

    if (!yard) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy cơ sở sân.'
        });
    }

    const subFields =
      await SubField.find({
        yardId: id
      })
        .sort({
          name: 1
        })
        .lean()
        .exec();

    const category =
      yard.categoryId
        ? await Category.findOne({
            _id:
              yard.categoryId
          })
            .lean()
            .exec()
        : null;

    const area =
      yard.areaId
        ? await Area.findOne({
            _id:
              yard.areaId
          })
            .lean()
            .exec()
        : null;

    const typeYardIds = [
      ...new Set(
        subFields
          .map(
            item =>
              item.typeYardId
          )
          .filter(Boolean)
      )
    ];

    const typeYards =
      typeYardIds.length
        ? await TypeYard.find({
            _id: {
              $in:
                typeYardIds
            }
          })
            .lean()
            .exec()
        : [];

    return reply
      .code(200)
      .send({
        success: true,

        data: {
          yard,

          category,

          area,

          subFields,

          typeYards
        }
      });
  } catch (error) {
    console.error(
      'GET FIELD DETAIL ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể tải thông tin cơ sở sân.'
      });
  }
}

/* =========================================================
 * TOGGLE STATUS
 * ========================================================= */

async function toggleFieldStatus(
  request,
  reply
) {
  try {
    const ownerId =
      getOwnerId(request);

    const id =
      normalizeId(
        request.params?.id
      );

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    if (!isValidId(id)) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Mã cơ sở sân không hợp lệ.'
        });
    }

    const yard =
      await Yard.findOne({
        _id: id,
        ownerId
      }).exec();

    if (!yard) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy cơ sở sân.'
        });
    }

    const requestedStatus =
      readStringValue(
        request.body?.status
      );

    if (
      requestedStatus ===
        'active' ||
      requestedStatus ===
        'inactive'
    ) {
      yard.status =
        requestedStatus;
    } else {
      yard.status =
        yard.status ===
        'active'
          ? 'inactive'
          : 'active';
    }

    yard.updatedAt =
      new Date();

    await yard.save();

    return reply
      .code(200)
      .send({
        success: true,

        message:
          yard.status ===
          'active'
            ? 'Đã kích hoạt cơ sở sân.'
            : 'Đã tạm ngưng cơ sở sân.',

        data: {
          _id:
            yard._id,

          status:
            yard.status
        }
      });
  } catch (error) {
    console.error(
      'TOGGLE FIELD STATUS ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể thay đổi trạng thái cơ sở sân.'
      });
  }
}

/* =========================================================
 * DELETE FIELD
 * ========================================================= */

async function deleteField(
  request,
  reply
) {
  try {
    const ownerId =
      getOwnerId(request);

    const id =
      normalizeId(
        request.params?.id
      );

    if (
      !isValidId(ownerId)
    ) {
      return reply
        .code(401)
        .send({
          success: false,
          message:
            'Không xác định được chủ sân.'
        });
    }

    if (!isValidId(id)) {
      return reply
        .code(400)
        .send({
          success: false,
          message:
            'Mã cơ sở sân không hợp lệ.'
        });
    }

    const yard =
      await Yard.findOne({
        _id: id,
        ownerId
      })
        .lean()
        .exec();

    if (!yard) {
      return reply
        .code(404)
        .send({
          success: false,
          message:
            'Không tìm thấy cơ sở sân.'
        });
    }

    /* -----------------------------------------------------
     * DELETE MAIN IMAGE
     * ----------------------------------------------------- */

    if (
      yard.image
    ) {
      await deleteUploadedFile(
        yard.image
      );
    }

    /* -----------------------------------------------------
     * DELETE SUB IMAGES
     * ----------------------------------------------------- */

    for (
      const image
      of yard.subImages || []
    ) {
      await deleteUploadedFile(
        image
      );
    }

    /* -----------------------------------------------------
     * DELETE SUBFIELDS
     * ----------------------------------------------------- */

    await SubField.deleteMany({
      yardId: id
    }).exec();

    /* -----------------------------------------------------
     * DELETE YARD
     * ----------------------------------------------------- */

    await Yard.deleteOne({
      _id: id,
      ownerId
    }).exec();

    return reply
      .code(200)
      .send({
        success: true,
        message:
          'Xóa cơ sở sân thành công.'
      });
  } catch (error) {
    console.error(
      'DELETE FIELD ERROR:',
      error
    );

    return reply
      .code(500)
      .send({
        success: false,
        message:
          'Không thể xóa cơ sở sân.'
      });
  }
}

/* =========================================================
 * EXPORTS
 * ========================================================= */

module.exports = {
  getOwnerFields,
  getOwnerFieldsApi,

  showCreateField,
  createField,

  showEditField,
  updateField,

  getFieldDetail,

  toggleFieldStatus,

  deleteField,

  getOwnerCategories,
  getOwnerTypeYards,
  getOwnerAreas
};