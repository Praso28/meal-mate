const logger = require('./logger');

/**
 * Log an unexpected error and send a 500. Database and stack details stay in the
 * logs; clients only see them outside production.
 */
function serverError(res, error) {
  if (error && error.code === '23505') {
    return res.status(409).json({ success: false, error: 'A record with these details already exists' });
  }
  if (error && error.code === '23503') {
    return res.status(400).json({ success: false, error: 'A referenced record does not exist' });
  }
  logger.error(error && error.stack ? error.stack : String(error));
  const message = process.env.NODE_ENV === 'production' ? 'Something went wrong' : error.message;
  return res.status(500).json({ success: false, error: message });
}

module.exports = { serverError };
