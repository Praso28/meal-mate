const { Pool } = require('pg');
const logger = require('./logger');

// Create a PostgreSQL connection pool
// DATABASE_URL (used by most hosts) wins over the individual DB_* settings.
// Set DB_SSL=true for hosted databases that require TLS.
const ssl = process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl })
  : new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      database: process.env.DB_NAME || 'mealmate',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
      ssl,
    });

// Log connection events

pool.on('error', (err) => {
  logger.error('PostgreSQL database error:', err);
});

/**
 * Execute a query with parameters
 * @param {string} text - SQL query text
 * @param {Array} params - Query parameters
 * @returns {Promise<Object>} Query result
 */
const query = async (text, params) => {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    
    logger.debug(`Executed query: ${text}`);
    logger.debug(`Query duration: ${duration}ms, rows: ${result.rowCount}`);
    
    return result;
  } catch (error) {
    logger.error(`Query error: ${error.message}`);
    logger.error(`Query: ${text}`);
    throw error;
  }
};

/**
 * Execute a transaction with multiple queries
 * @param {Function} callback - Transaction callback function that receives a client
 * @returns {Promise<any>} Transaction result
 */
const transaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error(`Transaction error: ${error.message}`);
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  query,
  transaction,
  pool
};
