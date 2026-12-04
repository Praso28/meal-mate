const path = require('path');
const http = require('http');
const socketIo = require('socket.io');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const logger = require('./utils/logger');
const db = require('./utils/db');
const { createApp, corsOptions } = require('./app');
const { migrate } = require('./migrate');
const { verifyToken } = require('./utils/auth');

if (!process.env.JWT_SECRET) {
  logger.error('JWT_SECRET is not set. Refusing to start.');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32) {
  logger.error('JWT_SECRET must be at least 32 characters in production.');
  process.exit(1);
}

const app = createApp();
const server = http.createServer(app);

const io = socketIo(server, {
  cors: { ...corsOptions, methods: ['GET', 'POST'] },
  path: '/socket.io/',
});

// A socket joins its own user room only after proving who it is with its JWT.
io.on('connection', (socket) => {
  socket.on('join', (payload) => {
    try {
      const token = (payload && payload.token) || socket.handshake.auth?.token;
      const user = verifyToken(token);
      socket.join(`user-${user.id}`);
    } catch (err) {
      socket.emit('error', 'Authentication failed');
    }
  });
});

app.set('io', io);

async function start() {
  if (process.env.RUN_MIGRATIONS !== 'false') {
    await migrate({ log: (m) => logger.info(m) });
  }
  const port = process.env.PORT || 3000;
  server.listen(port, () => {
    logger.info(`MealMate listening on port ${port} (${process.env.NODE_ENV || 'development'})`);
  });
}

function shutdown(signal) {
  logger.info(`${signal} received, shutting down`);
  io.close();
  server.close(() => db.pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error(`Unhandled rejection: ${err && err.message}`));

start().catch((err) => {
  logger.error(`Startup failed: ${err.message}`);
  process.exit(1);
});
