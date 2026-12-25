const mongoose = require('mongoose');
const { getConfig } = require('./config');
const { connectDatabase } = require('./db');
const { createApp } = require('./app');

async function main() {
  const config = getConfig();
  const connection = await connectDatabase(config);
  const server = createApp(config, connection).listen(config.port, config.host, () => {
    console.log('Campus Registry running at http://' + config.host + ':' + config.port);
  });
  server.on('error', async (error) => {
    console.error('Server failed:', error.message);
    await mongoose.disconnect();
    process.exit(1);
  });
  const close = () => server.close(async () => { await mongoose.disconnect(); process.exit(0); });
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
}
main().catch(async (err) => {
  console.error('Startup failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
