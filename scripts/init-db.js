const mongoose = require('mongoose');
const { getConfig } = require('../src/config');
const { connectDatabase } = require('../src/db');
(async () => {
  try {
    const db = await connectDatabase(getConfig());
    console.log('Database ready:', db.name, '— student collection and unique indexes verified.');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
})();
