require('dotenv').config();

const fastify = require('fastify')({
  logger: true
});

const path = require('path');
const connectDB = require('./config/db');

// ==========================================
// ROUTES
// ==========================================

const bookingRoutes =
  require('./routes/booking.route');

const paymentRoutes =
  require('./routes/payment.route');

const adminRoutes =
  require('./routes/admin.route');

const homeRoutes =
  require('./routes/home.route');

const authRoutes =
  require('./routes/auth.route');

const ownerVouchersRoutes =
  require('./routes/owner-vouchers.route');

const ownerFieldsRoutes =
  require('./routes/owner-fields.route');

const ownerDashboardRoutes =
  require('./routes/owner-dashboard.route');

const ownerBookingsRoutes =
  require('./routes/owner-bookings.route');

const ownerCustomersRoutes =
  require('./routes/owner-customers.route');

const ownerReviewRoutes =
  require('./routes/owner-review.route');

const ownerSettingsRoutes =
  require('./routes/owner-settings.route');

const customerRoutes =
  require('./routes/customer.route');

const adminOwnerRoutes =
  require('./routes/admin-owners.route');

const adminAreaRoutes =
  require('./routes/admin-areas.route');

const adminOwnersYardsRoutes =
  require('./routes/admin-owners-yards.route');

const adminCategoryRoutes =
  require('./routes/admin-category.route');

const adminTypeYardsRoutes =
  require('./routes/admin-type-yards.route');

const adminSettingsRoutes =
  require('./routes/admin-settings.route');

const voucherRoutes =
  require('./routes/voucher.route');

const reviewRoutes =
  require('./routes/review.route');

const conversationRoutes =
  require('./routes/conversation.route');

// ==========================================
// AUTH MIDDLEWARE
// ==========================================

const {
  verifyJWT,
  verifyRole
} = require('./middleware/auth.middleware');

// ==========================================
// PLUGINS
// ==========================================

async function registerPlugins() {
  // Multipart upload
  await fastify.register(
    require('@fastify/multipart'),
    {
      limits: {
        fileSize: 5 * 1024 * 1024
      }
    }
  );

  // Static files
  await fastify.register(
    require('@fastify/static'),
    {
      root: path.join(__dirname, 'public'),
      prefix: '/',
      decorateReply: false
    }
  );

  // Pug templates
  await fastify.register(
    require('@fastify/view'),
    {
      engine: {
        pug: require('pug')
      },
      root: path.join(__dirname, 'views')
    }
  );

  // CORS
  await fastify.register(
    require('@fastify/cors'),
    {
      origin: '*'
    }
  );

  // Cookie
  await fastify.register(
    require('@fastify/cookie')
  );
}

// ==========================================
// REGISTER ROUTES
// Không thêm prefix ở đây vì mỗi route file
// đã khai báo URL đầy đủ.
// ==========================================

async function registerRoutes() {
  await fastify.register(bookingRoutes);
  await fastify.register(paymentRoutes);

  await fastify.register(adminRoutes);
  await fastify.register(adminOwnerRoutes);
  await fastify.register(adminAreaRoutes);
  await fastify.register(adminOwnersYardsRoutes);
  await fastify.register(adminCategoryRoutes);
  await fastify.register(adminTypeYardsRoutes);
  await fastify.register(adminSettingsRoutes);

  await fastify.register(homeRoutes);
  await fastify.register(authRoutes);
  await fastify.register(customerRoutes);

  await fastify.register(reviewRoutes);
  await fastify.register(conversationRoutes);
  await fastify.register(ownerReviewRoutes);

  await fastify.register(ownerFieldsRoutes);
  await fastify.register(ownerVouchersRoutes);
  await fastify.register(ownerDashboardRoutes);
  await fastify.register(ownerBookingsRoutes);
  await fastify.register(ownerCustomersRoutes);

  await fastify.register(ownerSettingsRoutes);

  await fastify.register(voucherRoutes);
}

// ==========================================
// SYSTEM ROUTES
// ==========================================

// Chrome DevTools
fastify.get(
  '/.well-known/appspecific/com.chrome.devtools.json',
  async (request, reply) => {
    return reply.code(200).send({});
  }
);

// ==========================================
// OWNER DASHBOARD ENTRY
// ==========================================

// Chuyển /owner về dashboard chính.
// Dashboard chỉ được render bởi ownerDashboardRoutes.
fastify.get(
  '/owner',
  {
    preHandler: verifyJWT
  },
  async (request, reply) => {
    return reply.redirect('/owner/dashboard');
  }
);

// ==========================================
// OWNER - ADD YARD PAGE
// ==========================================

fastify.get(
  '/owner/yards/new',
  {
    preHandler: verifyRole('owner')
  },
  async (request, reply) => {
    return reply.view(
      'add-yard.pug',
      {
        user: request.user,
        activePage: 'add-yard',
        headerTitle: 'Thêm cơ sở sân mới',
        headerSubtitle:
          'Tạo cụm sân và các sân con linh hoạt'
      }
    );
  }
);

// ==========================================
// OWNER - SERVICES PAGE
// ==========================================
fastify.register(require('./routes/owner-services.route.js'));

// ==========================================
// OWNER - BOOKINGS PAGE
// ==========================================

// Chỉ giữ route này nếu owner-bookings.route.js
// chưa khai báo GET /owner/bookings.
// Nếu đã có, hãy xóa route này để tránh trùng.
fastify.get(
  '/owner/bookings',
  {
    preHandler: verifyRole('owner')
  },
  async (request, reply) => {
    return reply.view(
      'owner-bookings.pug',
      {
        user: request.user,
        activePage: 'don-dat'
      }
    );
  }
);

// ==========================================
// START SERVER
// ==========================================

async function start() {
  try {
    // 1. Kết nối MongoDB
    await connectDB();

    // 2. Đăng ký plugins
    await registerPlugins();

    // 3. Đăng ký các route
    await registerRoutes();

    // 4. Kiểm tra route và lỗi đăng ký trước khi listen
    await fastify.ready();

    fastify.log.info(
      '\n========== REGISTERED ROUTES ==========\n' +
      fastify.printRoutes() +
      '\n======================================='
    );

    // 5. Khởi động server
    const port = Number(process.env.PORT) || 8000;

    await fastify.listen({
      port,
      host: '127.0.0.1'
    });

    fastify.log.info(
      `SportHub server running at http://127.0.0.1:${port}`
    );
  } catch (error) {
    fastify.log.error(
      { err: error },
      'Không thể khởi động SportHub server'
    );

    process.exit(1);
  }
}

start();