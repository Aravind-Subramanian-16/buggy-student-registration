const mongoose = require('mongoose');
const Student = require('./student');
async function connectDatabase(config) {
  await mongoose.connect(config.mongoUri, { ...(config.dbName ? { dbName: config.dbName } : {}), serverSelectionTimeoutMS: 8000 });
  // Wait for unique indexes before accepting registrations.
  await Student.init();
  await Student.createIndexes();
  return mongoose.connection;
}
module.exports = { connectDatabase };
