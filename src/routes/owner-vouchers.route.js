const {
  getOwnerVouchers,
  getOwnerVouchersApi,
  showCreateVoucher,
  createVoucher,
  showEditVoucher,
  updateVoucher,
  getVoucherDetail,
  toggleVoucherStatus,
  deleteVoucher
} = require('../controllers/owner-vouchers.controller.js');

const {
  verifyRole
} = require('../middleware/auth.middleware.js');


async function ownerVouchersRoutes(fastify, options) {

  fastify.get(
    '/owner/vouchers',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerVouchers
  );

  fastify.get(
    '/owner/vouchers/create',
    {
      preHandler: verifyRole('owner')
    },
    showCreateVoucher
  );

  fastify.post(
    '/api/owner/vouchers',
    {
      preHandler: verifyRole('owner')
    },
    createVoucher
  );

  fastify.get(
    '/owner/vouchers/:id/edit',
    {
      preHandler: verifyRole('owner')
    },
    showEditVoucher
  );

  fastify.put(
    '/api/owner/vouchers/:id',
    {
      preHandler: verifyRole('owner')
    },
    updateVoucher
  );

  fastify.get(
    '/api/owner/vouchers',
    {
      preHandler: verifyRole('owner')
    },
    getOwnerVouchersApi
  );

  fastify.get(
    '/api/owner/vouchers/:id',
    {
      preHandler: verifyRole('owner')
    },
    getVoucherDetail
  );

  fastify.patch(
    '/api/owner/vouchers/:id/status',
    {
      preHandler: verifyRole('owner')
    },
    toggleVoucherStatus
  );

  fastify.delete(
    '/api/owner/vouchers/:id',
    {
      preHandler: verifyRole('owner')
    },
    deleteVoucher
  );
}


module.exports = ownerVouchersRoutes;