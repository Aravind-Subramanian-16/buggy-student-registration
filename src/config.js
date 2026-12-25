require('dotenv').config();
const env = process.env;
const isTest = env.NODE_ENV === 'test';
const isProduction = env.NODE_ENV === 'production';
function getConfig() {
  const mongoUri = isTest ? env.TEST_MONGODB_URI : env.MONGODB_URI;
  const dbName = isTest ? env.TEST_DB_NAME : undefined;
  if (!mongoUri) throw new Error('Set MONGODB_URI (or TEST_MONGODB_URI for tests) in .env.');
  if (isTest && !/^student_e2e_[a-f0-9]{16}$/.test(dbName || '')) {
    throw new Error('Refusing to test without an isolated student_e2e_* database.');
  }
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
  if (isProduction && env.SESSION_SECRET.startsWith('local-demo-')) throw new Error('Generate a unique production session secret.');
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  return { mongoUri, dbName, port, host: env.HOST || '127.0.0.1', secret: env.SESSION_SECRET, isTest, isProduction };
}
module.exports = { getConfig };
