const mongoose = require('mongoose');
const Yard = require('../models/yard.model');
function getOwnerId(request) {
  return (
    request.user?.id ||
    request.user?._id ||
    request.user?.userId
  );
}
function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}
function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}
function endOfToday() {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date;
}
function startOfMonth() {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date;
}


async function getOwnerYards(request, reply) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        error: 'Không xác định được chủ sân.'
      });
    }
    const yards = await Yard.find({
      owner: ownerId
    })
      .sort({
        createdAt: -1
      })
      .lean();
    const formattedYards = yards.map(function (yard) {
      const subFields =
        Array.isArray(yard.subFields)
          ? yard.subFields
          : [];
      const activeFields =
        subFields.filter(function (field) {
          return field.status !== 'inactive';
        }).length;
      return {
        ...yard,
        subFieldsCount:
          subFields.length,
        activeFields
      };

    });


    return reply.code(200).send({
      success: true,
      data: formattedYards
    });

  } catch (error) {

    console.error(
      'GET OWNER YARDS ERROR:',
      error
    );

    return reply.code(500).send({
      success: false,
      error: 'Không thể lấy danh sách sân.'
    });
  }
}

async function getOwnerDashboard(request, reply) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) {
      return reply.code(401).send({
        success: false,
        error: 'Không xác định được chủ sân.'
      });
    }
    const yards = await Yard.find({
      owner: ownerId
    })
      .sort({
        createdAt: -1
      })
      .lean();
    let totalFields = 0;
    yards.forEach(function (yard) {
      if (Array.isArray(yard.subFields)) {
        totalFields += yard.subFields.length;
      }
    });
    let Booking = null;
    try {
      Booking =
        mongoose.models.Booking ||
        mongoose.models.booking ||
        null;
    } catch (error) {
      Booking = null;
    }
    let totalCustomers = 0;
    let todayRevenue = 0;
    let monthRevenue = 0;

    let bookingsToday = [];
    let performanceList = [];
    let revenueChart = [];

    if (Booking) {
      const yardIds = yards.map(function (yard) {
        return yard._id;
      });

      const todayQuery = {
        $or: [
          {
            date: {
              $gte: startOfToday(),
              $lte: endOfToday()
            }
          },
          {
            bookingDate: {
              $gte: startOfToday(),
              $lte: endOfToday()
            }
          }
        ]
      };
      let ownerBookings = [];
      try {

        ownerBookings = await Booking.find({
          yard: {
            $in: yardIds
          }
        })
          .sort({
            createdAt: -1
          })
          .lean();

      } catch (error) {

        console.warn(
          'Không thể query Booking.yard:',
          error.message
        );

        ownerBookings = [];

      }

      bookingsToday =
        ownerBookings.filter(function (booking) {

          const bookingDate =
            booking.date ||
            booking.bookingDate ||
            booking.createdAt;

          if (!bookingDate) {
            return false;
          }

          const date =
            new Date(bookingDate);

          return (
            date >= startOfToday() &&
            date <= endOfToday()
          );

        });

      ownerBookings.forEach(function (booking) {

        const price =
          Number(
            booking.totalPrice ||
            booking.amount ||
            booking.price ||
            0
          );


        const bookingDate =
          booking.date ||
          booking.bookingDate ||
          booking.createdAt;


        if (!bookingDate) {
          return;
        }


        const date =
          new Date(bookingDate);


        // TODAY

        if (
          date >= startOfToday() &&
          date <= endOfToday()
        ) {

          todayRevenue += price;

        }
        if (
          date >= startOfMonth() &&
          date <= new Date()
        ) {

          monthRevenue += price;

        }

      });
      const customerIds = new Set();


      ownerBookings.forEach(function (booking) {

        const customer =
          booking.user ||
          booking.customer ||
          booking.customerId ||
          booking.userId;


        if (customer) {

          customerIds.add(
            String(
              customer._id ||
              customer
            )
          );

        }

      });


      totalCustomers =
        customerIds.size;

      bookingsToday =
        bookingsToday
          .slice(0, 10)
          .map(function (booking) {

            const yard =
              yards.find(function (item) {

                return String(item._id) ===
                  String(
                    booking.yard?._id ||
                    booking.yard
                  );

              });


            return {

              id: booking._id,

              yardName:
                yard?.name ||
                'Sân thể thao',

              startTime:
                booking.startTime ||
                booking.timeStart ||
                '--:--',

              endTime:
                booking.endTime ||
                booking.timeEnd ||
                '--:--',

              customerName:
                booking.customerName ||
                booking.userName ||
                '',

              totalPrice:
                Number(
                  booking.totalPrice ||
                  booking.amount ||
                  booking.price ||
                  0
                ),

              status:
                booking.status ||
                'Chờ xác nhận'

            };

          });


      // ------------------------------------------------------
      // PERFORMANCE
      // ------------------------------------------------------

      performanceList =
        yards.map(function (yard) {

          const yardBookings =
            ownerBookings.filter(function (booking) {

              return String(
                booking.yard?._id ||
                booking.yard
              ) === String(yard._id);

            });


          const subFieldCount =
            Array.isArray(yard.subFields)
              ? yard.subFields.length
              : 0;


          const percent =
            subFieldCount > 0
              ? Math.min(
                  Math.round(
                    (yardBookings.length /
                      (subFieldCount * 10)) *
                    100
                  ),
                  100
                )
              : 0;


          return {

            id: yard._id,

            name: yard.name,

            orders:
              yardBookings.length,

            percent

          };

        });


      // ------------------------------------------------------
      // REVENUE CHART - 7 NGÀY
      // ------------------------------------------------------

      for (
        let i = 6;
        i >= 0;
        i--
      ) {

        const date =
          new Date();

        date.setDate(
          date.getDate() - i
        );

        date.setHours(
          0,
          0,
          0,
          0
        );


        const nextDate =
          new Date(date);

        nextDate.setDate(
          nextDate.getDate() + 1
        );


        let revenue = 0;


        ownerBookings.forEach(function (booking) {

          const bookingDate =
            booking.date ||
            booking.bookingDate ||
            booking.createdAt;


          if (!bookingDate) {
            return;
          }


          const bookingDateObject =
            new Date(bookingDate);


          if (
            bookingDateObject >= date &&
            bookingDateObject < nextDate
          ) {

            revenue += Number(
              booking.totalPrice ||
              booking.amount ||
              booking.price ||
              0
            );

          }

        });


        revenueChart.push({

          label:
            `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`,

          revenue

        });

      }

    }


    // ========================================================
    // FORMAT YARDS
    // ========================================================

    const formattedYards =
      yards.map(function (yard) {

        const subFields =
          Array.isArray(yard.subFields)
            ? yard.subFields
            : [];


        const activeFields =
          subFields.filter(function (field) {

            return field.status !== 'inactive';

          }).length;


        return {

          ...yard,

          subFieldsCount:
            subFields.length,

          activeFields

        };

      });


    // ========================================================
    // RESPONSE
    // ========================================================

    return reply.code(200).send({

      success: true,

      data: {

        overview: {

          totalYards:
            yards.length,

          totalFields,

          totalCustomers,

          todayRevenue,

          monthRevenue

        },

        yards:
          formattedYards,

        bookingsToday,

        performanceList,

        revenueChart

      }

    });

  } catch (error) {

    console.error(
      'OWNER DASHBOARD ERROR:',
      error
    );

    return reply.code(500).send({

      success: false,

      error:
        error.message ||
        'Không thể tải dashboard owner.'

    });

  }

}


// ============================================================
// CREATE YARD
// ============================================================

async function createYard(request, reply) {

  try {

    const ownerId =
      getOwnerId(request);


    if (!ownerId) {

      return reply.code(401).send({
        success: false,
        error: 'Không xác định được chủ sân.'
      });

    }


    let name;
    let type;
    let category;
    let subType;
    let location;
    let priceMorning;
    let priceEvening;

    let mainImagePath = '';

    const subImagePaths = [];

    const subFieldNames = [];


    const parts =
      request.parts();


    for await (const part of parts) {

      if (part.type === 'field') {

        if (part.fieldname === 'name') {
          name = part.value;
        }

        if (part.fieldname === 'type') {
          type = part.value;
        }

        if (part.fieldname === 'category') {
          category = part.value;
        }

        if (part.fieldname === 'subType') {
          subType = part.value;
        }

        if (part.fieldname === 'location') {
          location = part.value;
        }

        if (part.fieldname === 'priceMorning') {
          priceMorning = Number(part.value);
        }

        if (part.fieldname === 'priceEvening') {
          priceEvening = Number(part.value);
        }

        if (
          part.fieldname === 'subFieldNames'
        ) {

          subFieldNames.push(
            part.value
          );

        }

      }

      else if (part.type === 'file') {

        const uploadDir =
          require('path').join(
            __dirname,
            '../public/uploads'
          );


        if (!require('fs').existsSync(uploadDir)) {

          require('fs').mkdirSync(
            uploadDir,
            {
              recursive: true
            }
          );

        }


        const filename =
          `${Date.now()}-${Math.round(Math.random() * 1E9)}${require('path').extname(part.filename)}`;


        const filepath =
          require('path').join(
            uploadDir,
            filename
          );


        await require('util')
          .promisify(
            require('stream').pipeline
          )(
            part.file,
            require('fs')
              .createWriteStream(filepath)
          );


        const relativePath =
          `/uploads/${filename}`;


        if (
          part.fieldname === 'image'
        ) {

          mainImagePath =
            relativePath;

        }

        else if (
          part.fieldname === 'subImages' &&
          subImagePaths.length < 3
        ) {

          subImagePaths.push(
            relativePath
          );

        }

      }

    }


    // ========================================================
    // VALIDATE
    // ========================================================

    if (!name || !name.trim()) {

      return reply.code(400).send({

        success: false,

        error:
          'Tên cơ sở sân không được để trống.'

      });

    }


    if (
      priceMorning != null &&
      priceMorning < 0
    ) {

      return reply.code(400).send({

        success: false,

        error:
          'Giá buổi sáng không thể âm.'

      });

    }


    if (
      priceEvening != null &&
      priceEvening < 0
    ) {

      return reply.code(400).send({

        success: false,

        error:
          'Giá buổi tối không thể âm.'

      });

    }


    const formattedSubFields =
      subFieldNames

        .filter(function (name) {

          return (
            name &&
            name.trim() !== ''
          );

        })

        .map(function (name) {

          return {

            name: name.trim(),

            status: 'active'

          };

        });


    if (
      formattedSubFields.length === 0
    ) {

      return reply.code(400).send({

        success: false,

        error:
          'Cơ sở phải có ít nhất một sân con.'

      });

    }


    // ========================================================
    // CREATE
    // ========================================================

    const newYard =
      await Yard.create({

        name:
          name.trim(),

        type:
          type || category || 'Sân thể thao',

        category,

        subType,

        location,

        priceMorning:
          priceMorning || 0,

        priceEvening:
          priceEvening || 0,

        owner:
          ownerId,

        image:
          mainImagePath,

        subImages:
          subImagePaths,

        subFields:
          formattedSubFields,

        status:
          'active'

      });


    return reply.code(201).send({

      success: true,

      message:
        'Thêm cơ sở sân thành công.',

      data:
        newYard

    });

  } catch (error) {

    console.error(
      'CREATE YARD ERROR:',
      error
    );

    return reply.code(500).send({

      success: false,

      error:
        error.message ||
        'Không thể thêm sân.'

    });

  }

}


// ============================================================
// UPDATE YARD
// ============================================================

async function updateYard(request, reply) {

  try {

    const ownerId =
      getOwnerId(request);

    const yardId =
      request.params.id;


    if (
      !isValidObjectId(yardId)
    ) {

      return reply.code(400).send({

        success: false,

        error:
          'ID sân không hợp lệ.'

      });

    }


    const existingYard =
      await Yard.findOne({

        _id:
          yardId,

        owner:
          ownerId

      });


    if (!existingYard) {

      return reply.code(404).send({

        success: false,

        error:
          'Không tìm thấy sân hoặc bạn không có quyền sửa.'

      });

    }


    let name;
    let type;
    let category;
    let subType;
    let location;
    let priceMorning;
    let priceEvening;


    const subFieldNames = [];


    let mainImagePath =
      existingYard.image || '';


    let subImagePaths =
      Array.isArray(
        existingYard.subImages
      )
        ? [...existingYard.subImages]
        : [];


    const parts =
      request.parts();


    for await (const part of parts) {

      if (part.type === 'field') {

        if (part.fieldname === 'name') {
          name = part.value;
        }

        if (part.fieldname === 'type') {
          type = part.value;
        }

        if (part.fieldname === 'category') {
          category = part.value;
        }

        if (part.fieldname === 'subType') {
          subType = part.value;
        }

        if (part.fieldname === 'location') {
          location = part.value;
        }

        if (
          part.fieldname === 'priceMorning'
        ) {

          priceMorning =
            Number(part.value);

        }

        if (
          part.fieldname === 'priceEvening'
        ) {

          priceEvening =
            Number(part.value);

        }

        if (
          part.fieldname === 'subFieldNames'
        ) {

          subFieldNames.push(
            part.value
          );

        }

      }

      else if (part.type === 'file') {

        const uploadDir =
          require('path').join(
            __dirname,
            '../public/uploads'
          );


        if (
          !require('fs')
            .existsSync(uploadDir)
        ) {

          require('fs').mkdirSync(
            uploadDir,
            {
              recursive: true
            }
          );

        }


        const filename =
          `${Date.now()}-${Math.round(Math.random() * 1E9)}${require('path').extname(part.filename)}`;


        const filepath =
          require('path').join(
            uploadDir,
            filename
          );


        await require('util')
          .promisify(
            require('stream').pipeline
          )(
            part.file,
            require('fs')
              .createWriteStream(filepath)
          );


        const relativePath =
          `/uploads/${filename}`;


        if (
          part.fieldname === 'image'
        ) {

          mainImagePath =
            relativePath;

        }

        else if (
          part.fieldname === 'subImages'
        ) {

          if (
            subImagePaths.length < 3
          ) {

            subImagePaths.push(
              relativePath
            );

          }

        }

      }

    }


    if (
      priceMorning != null &&
      priceMorning < 0
    ) {

      return reply.code(400).send({

        success: false,

        error:
          'Giá buổi sáng không thể âm.'

      });

    }


    if (
      priceEvening != null &&
      priceEvening < 0
    ) {

      return reply.code(400).send({

        success: false,

        error:
          'Giá buổi tối không thể âm.'

      });

    }


    const updatedData = {};


    if (name && name.trim()) {
      updatedData.name =
        name.trim();
    }

    if (type) {
      updatedData.type =
        type;
    }

    if (category) {
      updatedData.category =
        category;
    }

    if (subType) {
      updatedData.subType =
        subType;
    }

    if (location) {
      updatedData.location =
        location;
    }

    if (
      priceMorning != null
    ) {

      updatedData.priceMorning =
        priceMorning;

    }

    if (
      priceEvening != null
    ) {

      updatedData.priceEvening =
        priceEvening;

    }


    if (mainImagePath) {

      updatedData.image =
        mainImagePath;

    }


    if (
      subImagePaths.length > 0
    ) {

      updatedData.subImages =
        subImagePaths;

    }


    if (
      subFieldNames.length > 0
    ) {

      updatedData.subFields =
        subFieldNames

          .filter(function (name) {

            return (
              name &&
              name.trim() !== ''
            );

          })

          .map(function (name) {

            return {

              name:
                name.trim(),

              status:
                'active'

            };

          });

    }


    const updatedYard =
      await Yard.findOneAndUpdate(

        {
          _id:
            yardId,

          owner:
            ownerId

        },

        updatedData,

        {
          new: true,
          runValidators: true
        }

      );


    return reply.code(200).send({

      success: true,

      message:
        'Cập nhật sân thành công.',

      data:
        updatedYard

    });

  } catch (error) {

    console.error(
      'UPDATE YARD ERROR:',
      error
    );

    return reply.code(500).send({

      success: false,

      error:
        error.message ||
        'Không thể cập nhật sân.'

    });

  }

}


// ============================================================
// DELETE YARD
// ============================================================

async function deleteYard(request, reply) {

  try {

    const ownerId =
      getOwnerId(request);

    const yardId =
      request.params.id;


    if (
      !isValidObjectId(yardId)
    ) {

      return reply.code(400).send({

        success: false,

        error:
          'ID sân không hợp lệ.'

      });

    }


    const deletedYard =
      await Yard.findOneAndDelete({

        _id:
          yardId,

        owner:
          ownerId

      });


    if (!deletedYard) {

      return reply.code(404).send({

        success: false,

        error:
          'Không tìm thấy sân hoặc bạn không có quyền xóa.'

      });

    }


    return reply.code(200).send({

      success: true,

      message:
        'Đã xóa sân thành công.'

    });

  } catch (error) {

    console.error(
      'DELETE YARD ERROR:',
      error
    );

    return reply.code(500).send({

      success: false,

      error:
        error.message ||
        'Không thể xóa sân.'

    });

  }

}

module.exports = {

  getOwnerYards,

  getOwnerDashboard,

  createYard,

  updateYard,

  deleteYard

};