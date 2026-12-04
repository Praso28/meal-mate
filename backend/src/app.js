const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const logger = require('./utils/logger');
const db = require('./utils/db');
const { notFound, errorHandler } = require('./middleware/error');
const { DEMO_USERS } = require('./migrate');

const authRoutes = require('./routes/auth');
const donationRoutes = require('./routes/donation');
const foodBankRoutes = require('./routes/foodBank');
const volunteerAssignmentRoutes = require('./routes/volunteerAssignment');
const notificationRoutes = require('./routes/notification');
const inventoryRoutes = require('./routes/inventory');
const adminRoutes = require('./routes/admin');
const dashboardRoutes = require('./routes/dashboard');
const userRoutes = require('./routes/user');

// Comma-separated list of origins allowed to call the API from another site.
// Not needed when the API serves the frontend itself (same origin).
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const corsOptions = { origin: allowedOrigins, credentials: true };

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Hosted platforms sit behind one proxy; needed for correct client IPs in rate limiting.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'img-src': ["'self'", 'data:', 'https:'],
          'connect-src': ["'self'", 'ws:', 'wss:', ...allowedOrigins],
          // HTTPS hosts already redirect; the desktop app serves plain http on 127.0.0.1.
          'upgrade-insecure-requests': null,
        },
      },
    })
  );
  app.use(cors(corsOptions));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  }

  // Health check for load balancers and uptime monitors.
  app.get('/api/health', async (req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'ok', database: 'ok' });
    } catch (err) {
      logger.error(`Health check failed: ${err.message}`);
      res.status(503).json({ status: 'error', database: 'unreachable' });
    }
  });

  // Lets the landing page show the sample logins when demo data is enabled.
  app.get('/api/demo', (req, res) => {
    if (process.env.SEED_DEMO !== 'true') return res.json({ enabled: false });
    res.json({
      enabled: true,
      password: process.env.DEMO_PASSWORD || 'demo1234',
      accounts: DEMO_USERS.map(({ role, email }) => ({ role, email })),
    });
  });

  // Slow down password guessing and account spam.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: parseInt(process.env.AUTH_RATE_LIMIT || '20', 10),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, error: 'Too many attempts. Please try again in a few minutes.' },
  });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);

  app.use('/api/auth', authRoutes);
  app.use('/api/donations', donationRoutes);
  app.use('/api/foodbanks', foodBankRoutes);
  app.use('/api/volunteer-assignments', volunteerAssignmentRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api', notFound);

  // Serve the built frontend (single deployable service). The SPA handles its own routes.
  const staticDir = process.env.FRONTEND_DIST || path.join(__dirname, '../../frontend/dist');
  if (fs.existsSync(path.join(staticDir, 'index.html'))) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    app.get('*', (req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  } else {
    app.get('/', (req, res) => res.json({ message: 'MealMate API', status: 'running' }));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp, corsOptions };
