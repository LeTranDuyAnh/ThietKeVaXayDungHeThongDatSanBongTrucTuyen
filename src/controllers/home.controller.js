const Yard = require('../models/yard.model');
const SubField = require('../models/sub-fields.model');
const Category = require('../models/category.model');
const Area = require('../models/area.model');
const TypeYard = require('../models/type-yards.model');
const Review = require('../models/review.model');
const User = require('../models/user.model');

function getCityFromLocation(location) {
  if (!location) {
    return '';
  }

  const parts = String(location)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  return parts.length
    ? parts[parts.length - 1]
    : String(location).trim();
}

/**
 * Lấy danh sách hình ảnh của sân
 */
function getYardImages(yard) {
  const images = [];

  if (yard?.image) {
    images.push(String(yard.image));
  }

  if (Array.isArray(yard?.subImages)) {
    images.push(
      ...yard.subImages
        .filter(Boolean)
        .map((image) => String(image))
    );
  }

  const uniqueImages = [...new Set(images)];

  return uniqueImages.length
    ? uniqueImages
    : ['/uploads/default-yard.jpg'];
}

async function attachReviewStats(venues) {
  if (!Array.isArray(venues) || venues.length === 0) {
    return venues || [];
  }

  const yardIds = venues
    .map((venue) => String(venue?._id || venue?.id || '').trim())
    .filter(Boolean);

  if (yardIds.length === 0) {
    return venues;
  }

  const [stats, reviewFeedback] = await Promise.all([
    Review.aggregate([
      {
        $match: {
          yardId: { $in: yardIds },
          status: 'visible'
        }
      },
      {
        $group: {
          _id: '$yardId',
          averageRating: { $avg: '$rating' },
          reviewCount: { $sum: 1 }
        }
      }
    ]),
    Review.aggregate([
      {
        $match: {
          yardId: { $in: yardIds },
          status: 'visible',
          comment: { $exists: true, $nin: ['', null] }
        }
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$yardId',
          reviews: {
            $push: {
              comment: '$comment',
              rating: '$rating',
              createdAt: '$createdAt',
              customerId: '$customerId'
            }
          }
        }
      },
      {
        $project: {
          reviews: { $slice: ['$reviews', 2] }
        }
      }
    ])
  ]);

  const customerIds = [
    ...new Set(
      reviewFeedback.flatMap((item) =>
        (item.reviews || [])
          .map((review) => String(review.customerId || '').trim())
          .filter(Boolean)
      )
    )
  ];
  const customers = customerIds.length
    ? await User.find({ _id: { $in: customerIds } })
        .select('_id name')
        .lean()
    : [];
  const customerNameById = new Map(
    customers.map((customer) => [String(customer._id), customer.name])
  );

  const statsByYardId = new Map(
    stats.map((item) => [String(item._id), item])
  );
  const feedbackByYardId = new Map(
    reviewFeedback.map((item) => [
      String(item._id),
      (item.reviews || []).map((review) => ({
        ...review,
        customerName: customerNameById.get(String(review.customerId)) || 'Khách hàng'
      }))
    ])
  );

  return venues.map((venue) => {
    const venueId = String(venue._id || venue.id || '');
    const stat = statsByYardId.get(venueId);

    if (!stat) {
      return {
        ...venue,
        latestReviews: feedbackByYardId.get(venueId) || []
      };
    }

    return {
      ...venue,
      rating: Number(stat.averageRating || 0),
      averageRating: Number(stat.averageRating || 0),
      reviewCount: Number(stat.reviewCount || 0),
      reviewsCount: Number(stat.reviewCount || 0),
      latestReviews: feedbackByYardId.get(venueId) || []
    };
  });
}

/**
 * Escape ký tự đặc biệt để dùng trong RegExp
 */
function escapeRegex(value) {
  return String(value).replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );
}

/**
 * =========================================================
 * TRANSFORM SUB FIELD
 * =========================================================
 *
 * SubField được lấy từ collection:
 *
 * sub_fields
 *
 * và TypeYard được lookup thông qua:
 *
 * sub_fields.typeYardId
 *        ↓
 * type_yards._id
 */
function transformSubField(subField) {
  if (!subField) {
    return null;
  }

  const id = String(
    subField._id ||
    subField.id ||
    ''
  ).trim();

  if (!id) {
    return null;
  }

  const typeYard = subField.typeYard || null;

  const typeYardId = String(
    subField.typeYardId ||
    typeYard?._id ||
    ''
  ).trim();

  const typeYardName =
    typeYard?.name ||
    '';

  return {
    /**
     * ID SubField
     */
    _id: id,
    id,

    /**
     * Yard
     */
    yardId: String(
      subField.yardId || ''
    ).trim(),

    /**
     * Tên sân con
     */
    name:
      subField.name ||
      'Sân',

    /**
     * TypeYard
     */
    typeYardId,

    typeYard: typeYard
      ? {
          _id: String(
            typeYard._id || ''
          ),

          name:
            typeYard.name || '',

          categoryId:
            String(
              typeYard.categoryId || ''
            ),

          status:
            typeYard.status || ''
        }
      : null,

    /**
     * Tên loại sân
     *
     * Ví dụ:
     * "Sân 5 người"
     * "Sân 7 người"
     */
    typeYardName,

    /**
     * Trạng thái
     */
    status:
      subField.status ||
      'available'
  };
}

/**
 * =========================================================
 * TRANSFORM YARD
 * =========================================================
 */
function transformYard(yard) {
  if (!yard) {
    return null;
  }

  const images = getYardImages(yard);

  /**
   * SubField đã được lookup từ collection sub_fields
   */
  const subFields = Array.isArray(yard.subFields)
    ? yard.subFields
        .map(transformSubField)
        .filter(Boolean)
    : [];

  /**
   * Category
   */
  const category = yard.category || null;

  /**
   * Area
   */
  const area = yard.area || null;

  /**
   * Owner
   */
  const owner = yard.owner || null;

  const categoryId = String(
    yard.categoryId || ''
  ).trim();

  const areaId = String(
    yard.areaId || ''
  ).trim();

  const yardId = String(
    yard._id || ''
  ).trim();

  const categoryName =
    category?.name ||
    'Thể thao';

  const areaName =
    area?.city ||
    getCityFromLocation(yard.location) ||
    'Đang cập nhật';

  /**
   * =======================================================
   * LẤY DANH SÁCH TYPE YARD
   * =======================================================
   *
   * Một Yard có thể có nhiều SubField.
   *
   * Ví dụ:
   *
   * Sân 1 -> Sân 5 người
   * Sân 2 -> Sân 7 người
   *
   * => typeYards:
   *
   * [
   *   {
   *     _id: "TY001",
   *     name: "Sân 5 người"
   *   },
   *   {
   *     _id: "TY002",
   *     name: "Sân 7 người"
   *   }
   * ]
   */
  const typeYardsMap = new Map();

  subFields.forEach((subField) => {
    if (
      !subField.typeYardId ||
      !subField.typeYardName
    ) {
      return;
    }

    if (!typeYardsMap.has(subField.typeYardId)) {
      typeYardsMap.set(
        subField.typeYardId,
        {
          _id: subField.typeYardId,

          name:
            subField.typeYardName,

          categoryId:
            subField.typeYard?.categoryId ||
            categoryId,

          status:
            subField.typeYard?.status ||
            'active'
        }
      );
    }
  });

  const typeYards = [
    ...typeYardsMap.values()
  ];

  /**
   * Loại sân đầu tiên
   *
   * Dùng cho card/list nếu frontend chỉ cần
   * hiển thị một tên loại sân.
   */
  const typeYardName =
    typeYards.length > 0
      ? typeYards[0].name
      : '';

  return {
    /**
     * =====================================================
     * ID
     * =====================================================
     */
    _id: yardId,
    id: yardId,

    /**
     * =====================================================
     * THÔNG TIN SÂN
     * =====================================================
     */
    title:
      yard.name ||
      'Sân thể thao',

    name:
      yard.name ||
      'Sân thể thao',

    /**
     * =====================================================
     * CATEGORY
     * =====================================================
     */
    category: category
      ? {
          _id: String(
            category._id || ''
          ),

          name:
            category.name || '',

          status:
            category.status || ''
        }
      : null,

    categoryId,
    categoryName,

    /**
     * Alias frontend cũ
     */
    type: categoryName,
    sportType: categoryName,

    /**
     * =====================================================
     * AREA
     * =====================================================
     */
    area: area
      ? {
          _id: String(
            area._id || ''
          ),

          city:
            area.city || ''
        }
      : null,

    areaId,
    areaName,
    city: areaName,

    /**
     * =====================================================
     * ĐỊA CHỈ
     * =====================================================
     */
    address:
      yard.location ||
      areaName ||
      'Chưa cập nhật địa chỉ',

    location:
      yard.location ||
      areaName ||
      '',

    /**
     * =====================================================
     * HÌNH ẢNH
     * =====================================================
     */
    image:
      images[0],

    images,

    subImages:
      Array.isArray(yard.subImages)
        ? yard.subImages
        : [],

    /**
     * =====================================================
     * GIÁ
     * =====================================================
     */
    priceMorning:
      Number(
        yard.priceMorning || 0
      ),

    priceEvening:
      Number(
        yard.priceEvening || 0
      ),

    rating:
      Number(yard.rating || 0),

    averageRating:
      Number(yard.rating || 0),

    reviewCount:
      Number(yard.reviewCount || 0),

    reviewsCount:
      Number(yard.reviewCount || 0),

    /**
     * Alias frontend cũ
     */
    morningPrice:
      Number(
        yard.priceMorning || 0
      ),

    peakPrice:
      Number(
        yard.priceEvening || 0
      ),

    /**
     * =====================================================
     * THỜI GIAN MỞ CỬA
     * =====================================================
     */
    openingTime:
      yard.openingTime ||
      '06:00',

    closingTime:
      yard.closingTime ||
      '23:00',

    openTime:
      yard.openingTime ||
      '06:00',

    closeTime:
      yard.closingTime ||
      '23:00',

    openingHours:
      `${yard.openingTime || '06:00'} - ${
        yard.closingTime || '23:00'
      }`,

    /**
     * =====================================================
     * MÔ TẢ
     * =====================================================
     */
    description:
      yard.description || '',

    /**
     * =====================================================
     * TRẠNG THÁI
     * =====================================================
     */
    status:
      yard.status ||
      'active',

    /**
     * =====================================================
     * OWNER
     * =====================================================
     */
    ownerId: String(
      yard.ownerId || ''
    ).trim(),

    owner: owner
      ? {
          _id: String(
            owner._id || ''
          ),

          name:
            owner.name || '',

          email:
            owner.email || '',

          phone:
            owner.phone || '',

          role:
            owner.role || '',

          status:
            owner.status || ''
        }
      : null,

    ownerName:
      owner?.name || '',

    ownerPhone:
      owner?.phone || '',

    /**
     * =====================================================
     * SUB FIELDS
     * =====================================================
     */
    subFields,

    subFieldCount:
      subFields.length,

    /**
     * =====================================================
     * TYPE YARD
     * =====================================================
     *
     * Danh sách loại sân thuộc Yard
     */
    typeYards,

    /**
     * Tên loại sân đầu tiên
     *
     * Ví dụ:
     * "Sân 5 người"
     */
    typeYardName,

    /**
     * =====================================================
     * BADGES
     * =====================================================
     */
    badges:
      subFields
        .slice(0, 2)
        .map(
          (subField) =>
            subField.name ||
            'Sân'
        )
  };
}

/**
 * =========================================================
 * LOOKUP OWNER
 * =========================================================
 */
function buildOwnerLookupPipeline() {
  return [
    {
      $lookup: {
        from: 'users',

        let: {
          ownerId: '$ownerId'
        },

        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $ne: [
                      '$$ownerId',
                      null
                    ]
                  },

                  {
                    $eq: [
                      {
                        $toString: '$_id'
                      },

                      {
                        $toString:
                          '$$ownerId'
                      }
                    ]
                  }
                ]
              }
            }
          },

          {
            $project: {
              _id: 1,
              name: 1,
              email: 1,
              phone: 1,
              role: 1,
              status: 1
            }
          }
        ],

        as: 'ownerData'
      }
    },

    {
      $unwind: {
        path: '$ownerData',

        preserveNullAndEmptyArrays:
          true
      }
    },

    {
      $set: {
        owner: '$ownerData'
      }
    },

    {
      $project: {
        ownerData: 0
      }
    }
  ];
}

/**
 * =========================================================
 * LOOKUP CATEGORY
 * =========================================================
 */
function buildCategoryLookupPipeline() {
  return [
    {
      $lookup: {
        from: 'categories',

        let: {
          categoryId:
            '$categoryId'
        },

        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $ne: [
                      '$$categoryId',
                      null
                    ]
                  },

                  {
                    $eq: [
                      {
                        $toString: '$_id'
                      },

                      {
                        $toString:
                          '$$categoryId'
                      }
                    ]
                  }
                ]
              }
            }
          },

          {
            $project: {
              _id: 1,
              name: 1,
              status: 1
            }
          }
        ],

        as: 'categoryData'
      }
    },

    {
      $unwind: {
        path: '$categoryData',

        preserveNullAndEmptyArrays:
          true
      }
    },

    {
      $set: {
        category:
          '$categoryData'
      }
    },

    {
      $project: {
        categoryData: 0
      }
    }
  ];
}

/**
 * =========================================================
 * LOOKUP AREA
 * =========================================================
 */
function buildAreaLookupPipeline() {
  return [
    {
      $lookup: {
        from: 'areas',

        let: {
          areaId: '$areaId'
        },

        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $ne: [
                      '$$areaId',
                      null
                    ]
                  },

                  {
                    $eq: [
                      {
                        $toString: '$_id'
                      },

                      {
                        $toString:
                          '$$areaId'
                      }
                    ]
                  }
                ]
              }
            }
          },

          {
            $project: {
              _id: 1,
              city: 1
            }
          }
        ],

        as: 'areaData'
      }
    },

    {
      $unwind: {
        path: '$areaData',

        preserveNullAndEmptyArrays:
          true
      }
    },

    {
      $set: {
        area: '$areaData'
      }
    },

    {
      $project: {
        areaData: 0
      }
    }
  ];
}

/**
 * =========================================================
 * LOOKUP SUB FIELD + TYPE YARD
 * =========================================================
 *
 * Quan hệ:
 *
 * yards._id
 *    ↓
 * sub_fields.yardId
 *
 * sub_fields.typeYardId
 *    ↓
 * type_yards._id
 */
function buildSubFieldLookupPipeline() {
  return [
    {
      $lookup: {
        from: 'sub_fields',

        let: {
          yardId: '$_id'
        },

        pipeline: [
          /**
           * -------------------------------------------------
           * Match SubField thuộc Yard
           * -------------------------------------------------
           */
          {
            $match: {
              $expr: {
                $eq: [
                  {
                    $toString:
                      '$yardId'
                  },

                  {
                    $toString:
                      '$$yardId'
                  }
                ]
              }
            }
          },

          /**
           * -------------------------------------------------
           * Lookup TypeYard
           * -------------------------------------------------
           *
           * sub_fields.typeYardId
           *          ↓
           * type_yards._id
           */
          {
            $lookup: {
              from: 'type_yards',

              let: {
                typeYardId:
                  '$typeYardId'
              },

              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        {
                          $ne: [
                            '$$typeYardId',
                            null
                          ]
                        },

                        {
                          $eq: [
                            {
                              $toString:
                                '$_id'
                            },

                            {
                              $toString:
                                '$$typeYardId'
                            }
                          ]
                        }
                      ]
                    }
                  }
                },

                {
                  $project: {
                    _id: 1,
                    categoryId: 1,
                    name: 1,
                    status: 1
                  }
                }
              ],

              as: 'typeYardData'
            }
          },

          /**
           * -------------------------------------------------
           * Convert array TypeYard thành object
           * -------------------------------------------------
           */
          {
            $unwind: {
              path:
                '$typeYardData',

              preserveNullAndEmptyArrays:
                true
            }
          },

          /**
           * -------------------------------------------------
           * Gán typeYard
           * -------------------------------------------------
           */
          {
            $set: {
              typeYard:
                '$typeYardData'
            }
          },

          /**
           * -------------------------------------------------
           * Chỉ lấy field cần thiết
           * -------------------------------------------------
           */
          {
            $project: {
              _id: 1,
              yardId: 1,
              name: 1,
              typeYardId: 1,
              typeYard: 1,
              status: 1
            }
          },

          /**
           * -------------------------------------------------
           * Sort SubField
           * -------------------------------------------------
           */
          {
            $sort: {
              name: 1,
              _id: 1
            }
          }
        ],

        as: 'subFields'
      }
    }
  ];
}

/**
 * =========================================================
 * COMMON LOOKUP
 * =========================================================
 */
function buildCommonLookupPipeline() {
  return [
    ...buildOwnerLookupPipeline(),

    ...buildCategoryLookupPipeline(),

    ...buildAreaLookupPipeline(),

    ...buildSubFieldLookupPipeline()
  ];
}

/**
 * =========================================================
 * FILTER YARD
 * =========================================================
 *
 * Query:
 *
 * ?sport=CAT001
 * ?location=AREA001
 */
function buildYardMatch(query = {}) {
  const {
    sport,
    location
  } = query;

  const conditions = [
    {
      status: 'active'
    }
  ];

  /**
   * Filter Category
   */
  if (
    sport &&
    String(sport).trim()
  ) {
    conditions.push({
      categoryId:
        String(sport).trim()
    });
  }

  /**
   * Filter Area
   */
  if (
    location &&
    String(location).trim()
  ) {
    conditions.push({
      areaId:
        String(location).trim()
    });
  }

  if (conditions.length === 1) {
    return conditions[0];
  }

  return {
    $and: conditions
  };
}

/**
 * =========================================================
 * CHECK SEARCH QUERY
 * =========================================================
 */
function hasSearchQuery(query = {}) {
  return [
    'keyword',
    'sport',
    'location'
  ].some(
    (key) =>
      query[key] &&
      String(query[key]).trim()
  );
}

/**
 * =========================================================
 * KEYWORD SEARCH
 * =========================================================
 *
 * Tìm theo:
 *
 * - Yard.name
 * - Yard.location
 * - Yard.description
 * - Category.name
 * - Area.city
 * - TypeYard.name
 */
function buildKeywordMatchStage(keyword) {
  const text =
    String(keyword || '').trim();

  if (!text) {
    return [];
  }

  const regex = new RegExp(
    escapeRegex(text),
    'i'
  );

  return [
    {
      $match: {
        $or: [
          {
            name: regex
          },

          {
            location: regex
          },

          {
            description: regex
          },

          {
            'category.name':
              regex
          },

          {
            'area.city':
              regex
          },

          /**
           * Tìm theo tên loại sân
           *
           * Ví dụ:
           * keyword=Sân 5 người
           */
          {
            'subFields.typeYard.name':
              regex
          }
        ]
      }
    }
  ];
}

/**
 * =========================================================
 * LOAD CATEGORY + AREA
 * =========================================================
 */
async function loadCategoriesAndAreas(req) {
  let categories = [];
  let areas = [];

  try {
    categories = await Category
      .find({
        status: 'active'
      })
      .sort({
        name: 1
      })
      .lean();
  } catch (categoryError) {
    req.log.error(
      {
        err: categoryError
      },
      'LOAD CATEGORY ERROR'
    );
  }

  try {
    areas = await Area
      .find({})
      .sort({
        city: 1
      })
      .lean();
  } catch (areaError) {
    req.log.error(
      {
        err: areaError
      },
      'LOAD AREA ERROR'
    );
  }

  return {
    categories,
    areas
  };
}

/**
 * =========================================================
 * HOME PAGE
 * =========================================================
 */
async function getHomePage(
  req,
  reply
) {
  try {
    const query =
      req.query || {};

    /**
     * Load Category
     */
    const categories =
      await Category
        .find({
          status: 'active'
        })
        .sort({
          name: 1
        })
        .lean();

    /**
     * Load Area
     */
    const areas =
      await Area
        .find({})
        .sort({
          city: 1
        })
        .lean();

    /**
     * Filter Yard
     */
    const match =
      buildYardMatch(query);

    /**
     * Load Yard
     */
    const yards =
      await Yard.aggregate([
        {
          $match: match
        },

        {
          $sort: {
            createdAt: -1
          }
        },

        {
          $limit: 12
        },

        ...buildCommonLookupPipeline()
      ]);

    /**
     * Transform dữ liệu
     */
    const venues = await attachReviewStats(
      yards
        .map(transformYard)
        .filter(Boolean)
    );

    return reply.view(
      'home.pug',
      {
        yards,

        venues,

        categories,

        areas,

        query,

        currentSport:
          query.sport
            ? String(
                query.sport
              )
            : '',

        currentArea:
          query.location
            ? String(
                query.location
              )
            : '',

        activePage: 'home'
      }
    );
  } catch (error) {
    req.log.error(
      {
        err: error
      },
      'GET HOME PAGE ERROR'
    );

    /**
     * Nếu load sân lỗi
     * vẫn load Category + Area
     */
    const {
      categories,
      areas
    } =
      await loadCategoriesAndAreas(
        req
      );

    const query =
      req.query || {};

    return reply.view(
      'home.pug',
      {
        yards: [],

        venues: [],

        categories,

        areas,

        query,

        currentSport:
          query.sport
            ? String(
                query.sport
              )
            : '',

        currentArea:
          query.location
            ? String(
                query.location
              )
            : '',

        activePage: 'home'
      }
    );
  }
}

/**
 * =========================================================
 * SEARCH PAGE
 * =========================================================
 *
 * GET /search
 */
async function getSearchPage(
  req,
  reply
) {
  const query =
    req.query || {};

  const {
    categories,
    areas
  } =
    await loadCategoriesAndAreas(
      req
    );

  return reply.view(
    'search.pug',
    {
      title:
        'Tìm kiếm sân - SportHub',

      categories,

      areas,

      query,

      activePage: 'search'
    }
  );
}

/**
 * =========================================================
 * API: GET /api/yards
 * =========================================================
 *
 * Query:
 *
 * ?keyword=...
 * ?sport=CAT001
 * ?location=AREA001
 */
async function getYards(
  req,
  reply
) {
  try {
    const query =
      req.query || {};

    const match =
      buildYardMatch(query);

    let yards;

    /**
     * =====================================================
     * SEARCH MODE
     * =====================================================
     */
    if (
      hasSearchQuery(query)
    ) {
      yards =
        await Yard.aggregate([
          {
            $match: match
          },

          {
            $sort: {
              createdAt: -1
            }
          },

          /**
           * Lookup:
           * Owner
           * Category
           * Area
           * SubField
           * TypeYard
           */
          ...buildCommonLookupPipeline(),

          /**
           * Keyword
           */
          ...buildKeywordMatchStage(
            query.keyword
          ),

          /**
           * Giới hạn kết quả
           */
          {
            $limit: 60
          }
        ]);
    }

    /**
     * =====================================================
     * HOME MODE
     * =====================================================
     *
     * Mỗi Category tối đa 5 Yard
     */
    else {
      yards =
        await Yard.aggregate([
          {
            $match: match
          },

          {
            $sort: {
              createdAt: -1
            }
          },

          /**
           * Group theo Category
           */
          {
            $group: {
              _id:
                '$categoryId',

              yards: {
                $push: '$$ROOT'
              }
            }
          },

          /**
           * Mỗi category lấy 5 sân
           */
          {
            $project: {
              yards: {
                $slice: [
                  '$yards',
                  5
                ]
              }
            }
          },

          {
            $unwind:
              '$yards'
          },

          {
            $replaceRoot: {
              newRoot:
                '$yards'
            }
          },

          /**
           * Lookup:
           * Owner
           * Category
           * Area
           * SubField
           * TypeYard
           */
          ...buildCommonLookupPipeline()
        ]);
    }

    /**
     * Transform
     */
    const venues = await attachReviewStats(
      yards
        .map(transformYard)
        .filter(Boolean)
    );

    return reply
      .code(200)
      .send({
        success: true,

        data: venues
      });
  } catch (error) {
    req.log.error(
      {
        err: error
      },
      'GET /api/yards ERROR'
    );

    return reply
      .code(500)
      .send({
        success: false,

        message:
          'Không thể lấy danh sách sân từ cơ sở dữ liệu.',

        data: []
      });
  }
}

/**
 * =========================================================
 * API: GET /api/yards/:id
 * =========================================================
 */
async function getYardById(
  req,
  reply
) {
  try {
    const {
      id
    } = req.params;

    if (!id) {
      return reply
        .code(400)
        .send({
          success: false,

          message:
            'Thiếu mã sân.',

          data: null
        });
    }

    /**
     * Yard._id là String
     */
    const yards =
      await Yard.aggregate([
        {
          $match: {
            _id:
              String(id).trim()
          }
        },

        /**
         * Lookup:
         * Owner
         * Category
         * Area
         * SubField
         * TypeYard
         */
        ...buildCommonLookupPipeline()
      ]);

    if (
      !yards ||
      yards.length === 0
    ) {
      return reply
        .code(404)
        .send({
          success: false,

          message:
            'Không tìm thấy sân.',

          data: null
        });
    }

    const [venue] = await attachReviewStats([
      transformYard(yards[0])
    ]);

    return reply
      .code(200)
      .send({
        success: true,

        data: venue
      });
  } catch (error) {
    req.log.error(
      {
        err: error
      },
      'GET /api/yards/:id ERROR'
    );

    return reply
      .code(500)
      .send({
        success: false,

        message:
          'Không thể lấy thông tin sân.',

        data: null
      });
  }
}

/**
 * =========================================================
 * EXPORT
 * =========================================================
 */
module.exports = {
  getHomePage,
  getSearchPage,
  getYards,
  getYardById
};