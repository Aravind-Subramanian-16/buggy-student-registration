import mongoose from 'mongoose';
export default async function cleanup() {
  const name = process.env.TEST_DB_NAME || '';
  if (!/^student_e2e_[a-f0-9]{16}$/.test(name)) throw new Error('Refusing to drop a non-test database.');
  const client = new mongoose.mongo.MongoClient(process.env.TEST_MONGODB_URI!, { serverSelectionTimeoutMS: 5000 });
  try { await client.connect(); await client.db(name).dropDatabase(); }
  finally { await client.close(); }
}
