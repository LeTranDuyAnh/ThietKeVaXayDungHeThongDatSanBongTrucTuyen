const mongoose = require('mongoose');

/**
 * Sinh mã tài khoản:
 * admin    -> AD001
 * owner    -> ON001
 * customer -> KH001
 */
async function generateUserCode(role) {
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB chưa được kết nối');
  }

  const db = mongoose.connection.db;

  const prefixMap = {
    admin: 'AD',
    owner: 'ON',
    customer: 'KH'
  };

  const prefix = prefixMap[role];

  if (!prefix) {
    throw new Error(`Role không hợp lệ: ${role}`);
  }

  const lastUser = await db
    .collection('users')
    .find({
      _id: {
        $regex: `^${prefix}\\d+$`
      }
    })
    .sort({
      _id: -1
    })
    .limit(1)
    .next();

  let nextNumber = 1;

  if (lastUser && lastUser._id) {
    const number = parseInt(
      String(lastUser._id).replace(prefix, ''),
      10
    );

    if (!isNaN(number)) {
      nextNumber = number + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(3, '0')}`;
}

module.exports = {
  generateUserCode
};