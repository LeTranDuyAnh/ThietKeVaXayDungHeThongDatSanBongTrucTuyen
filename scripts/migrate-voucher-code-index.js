require('dotenv').config();
const mongoose = require('mongoose');

async function migrateVoucherCodeIndex() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI chưa được cấu hình.');
  }

  await mongoose.connect(uri);
  const collection = mongoose.connection.collection('vouchers');
  const indexes = await collection.indexes();
  const uniqueCodeIndex = indexes.find((index) =>
    index.unique &&
    Object.keys(index.key || {}).length === 1 &&
    index.key.code === 1
  );

  if (!uniqueCodeIndex) {
    console.log('Không có unique index trên vouchers.code; không cần migration.');
    return;
  }

  await collection.dropIndex(uniqueCodeIndex.name);
  console.log(`Đã xóa unique index ${uniqueCodeIndex.name} trên vouchers.code.`);
}

migrateVoucherCodeIndex()
  .catch((error) => {
    console.error('Không thể cập nhật index mã voucher:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });