const { verifyToken } = require('../utils/auth');
const logger = require('../utils/logger');
const db = require('../utils/db');
const jwt = require('jsonwebtoken');

/**
 * Authentication middleware
 * Verifies JWT token and adds user data to request
 */
const auth = async (req, res, next) => {
    try {
        // Get token from header
        const authHeader = req.header('Authorization');
        const token = authHeader?.startsWith('Bearer ')
            ? authHeader.replace('Bearer ', '')
            : authHeader;

        if (!token) {
            return res.status(401).json({
                success: false,
                error: 'No authentication token provided'
            });
        }

        // Verify token, then make sure the account still exists and is active,
        // so deleting or deactivating a user takes effect immediately.
        const decoded = verifyToken(token);
        const { rows } = await db.query('SELECT id, email, role, is_active FROM users WHERE id = $1', [decoded.id]);
        const user = rows[0];
        if (!user || user.is_active === false) {
            return res.status(401).json({ success: false, error: 'Account is not active' });
        }
        req.user = { id: user.id, email: user.email, role: user.role };
        next();
    } catch (error) {
        if (!(error instanceof jwt.JsonWebTokenError)) {
            logger.error(`Authentication check failed: ${error.message}`);
            return res.status(500).json({ success: false, error: 'Authentication check failed' });
        }
        res.status(401).json({
            success: false,
            error: 'Invalid or expired token'
        });
    }
};

/**
 * Role-based authorization middleware
 * @param {string[]} roles - Array of allowed roles
 * @returns {Function} Middleware function
 */
const authorize = (roles = []) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: 'User not authenticated'
            });
        }

        // Check if user role is in allowed roles
        if (roles.length && !roles.includes(req.user.role)) {
            logger.warn(`Authorization failed: User ${req.user.id} with role ${req.user.role} attempted to access restricted route`);
            return res.status(403).json({
                success: false,
                error: 'You do not have permission to perform this action'
            });
        }

        next();
    };
};

// Role constants
const ROLES = {
    ADMIN: 'admin',
    DONOR: 'donor',
    VOLUNTEER: 'volunteer',
    FOODBANK: 'foodbank'
};

module.exports = {
    auth,
    authorize,
    ROLES
};