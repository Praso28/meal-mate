const { serverError } = require('../utils/http');
const User = require('../models/user');
const Donation = require('../models/donation');
const logger = require('../utils/logger');

/**
 * Get all users
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getUsers = async (req, res) => {
  try {
    const users = await User.findAll();
    res.json(users);
  } catch (error) {
    logger.error('Error getting users:', error);
    serverError(res, error);
  }
};

/**
 * Get user by ID
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    logger.error('Error getting user by ID:', error);
    serverError(res, error);
  }
};

/**
 * Create a new user
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.createUser = async (req, res) => {
  try {
    const { email, password, name, role, phone, address, city, state, zip_code } = req.body;

    if (!email || !password || !name || !role) {
      return res.status(400).json({ error: 'Name, email, password and role are required' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    if (!User.VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    // Check if email already exists
    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'Email already in use' });
    }

    // Create new user
    const user = await User.create({
      email,
      password,
      name,
      role,
      phone,
      address,
      city,
      state,
      zip_code
    });

    res.status(201).json(user);
  } catch (error) {
    logger.error('Error creating user:', error);
    serverError(res, error);
  }
};

/**
 * Update a user
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.updateUser = async (req, res) => {
  try {
    const { name, email, role, phone, address, city, state, zip_code, is_active } = req.body;

    // Check if user exists
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Update user
    if (Number(req.params.id) === req.user.id && (role && role !== 'admin' || is_active === false)) {
      return res.status(400).json({ error: 'You cannot remove your own admin access' });
    }

    if (req.body.password !== undefined && req.body.password !== '') {
      if (String(req.body.password).length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters' });
      }
      await User.updatePassword(req.params.id, String(req.body.password));
    }

    const updatedUser = await User.adminUpdate(req.params.id, {
      name,
      email,
      role,
      phone,
      address,
      city,
      state,
      zip_code,
      is_active
    });

    res.json(updatedUser);
  } catch (error) {
    logger.error('Error updating user:', error);
    serverError(res, error);
  }
};

/**
 * Delete a user
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.deleteUser = async (req, res) => {
  try {
    // Check if user exists
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own account' });
    }

    await User.delete(req.params.id);

    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    if (error.code === '23503') {
      return res.status(409).json({ error: 'This user has donations or inventory on record. Deactivate the account instead.' });
    }
    logger.error('Error deleting user:', error);
    serverError(res, error);
  }
};

/**
 * Get all donations
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getDonations = async (req, res) => {
  try {
    let donations;

    if (req.query.status) {
      // Filter by status
      donations = await Donation.findByStatus(req.query.status);
    } else {
      // Get all donations
      donations = await Donation.findAll();
    }

    res.json(donations);
  } catch (error) {
    logger.error('Error getting donations:', error);
    serverError(res, error);
  }
};

/**
 * Get donation statistics
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getDonationStats = async (req, res) => {
  try {
    const stats = await Donation.getStats();
    res.json(stats);
  } catch (error) {
    logger.error('Error getting donation stats:', error);
    serverError(res, error);
  }
};

/**
 * Get user statistics
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getUserStats = async (req, res) => {
  try {
    const stats = await User.getStats();
    res.json(stats);
  } catch (error) {
    logger.error('Error getting user stats:', error);
    serverError(res, error);
  }
};

/**
 * Get admin dashboard statistics
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getAdminStats = async (req, res) => {
  try {
    // Get user statistics
    const userStats = await User.getStats();

    // Get donation statistics
    const donationStats = await Donation.getStats();

    // Combine statistics
    const stats = {
      totalUsers: parseInt(userStats.total_users) || 0,
      activeVolunteers: parseInt(userStats.volunteer_count) || 0,
      foodBanks: parseInt(userStats.foodbank_count) || 0,
      totalDonations: parseInt(donationStats.total_donations) || 0,
      pendingDonations: parseInt(donationStats.pending_donations) || 0,
      completedDonations: parseInt(donationStats.completed_donations) || 0,
      assignedVolunteers: parseInt(userStats.assigned_volunteer_count) || 0
    };

    res.json(stats);
  } catch (error) {
    logger.error('Error getting admin stats:', error);
    serverError(res, error);
  }
};

const db = require('../config/db');
const SETTING_KEYS = ['system_name', 'contact_email', 'max_donation_days'];

/**
 * Application settings stored in the settings table.
 */
exports.getSettings = async (req, res) => {
  try {
    const { rows } = await db.query('SELECT key, value FROM settings WHERE key = ANY($1)', [SETTING_KEYS]);
    res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
  } catch (error) {
    serverError(res, error);
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const updates = {};
    for (const key of SETTING_KEYS) if (req.body[key] !== undefined) updates[key] = String(req.body[key]).trim();
    if (updates.system_name !== undefined && (!updates.system_name || updates.system_name.length > 100)) {
      return res.status(400).json({ error: 'Application name is required (up to 100 characters)' });
    }
    if (updates.contact_email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.contact_email)) {
      return res.status(400).json({ error: 'Support email must be a valid email address' });
    }
    if (updates.max_donation_days !== undefined) {
      const days = Number(updates.max_donation_days);
      if (!Number.isInteger(days) || days < 1 || days > 90) {
        return res.status(400).json({ error: 'Maximum donation days must be between 1 and 90' });
      }
    }
    for (const [key, value] of Object.entries(updates)) {
      await db.query(
        `INSERT INTO settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
        [key, value]
      );
    }
    return exports.getSettings(req, res);
  } catch (error) {
    serverError(res, error);
  }
};

/**
 * Top donors by number of donations and volunteers by completed deliveries.
 */
exports.getLeaderboard = async (req, res) => {
  try {
    const donors = await db.query(
      `SELECT u.id, u.name, COUNT(d.id)::int AS donations
       FROM users u JOIN donations d ON d.donor_id = u.id
       GROUP BY u.id ORDER BY donations DESC, u.name LIMIT 5`
    );
    const volunteers = await db.query(
      `SELECT u.id, u.name, COUNT(d.id)::int AS completed
       FROM users u JOIN donations d ON d.volunteer_id = u.id AND d.status = 'completed'
       GROUP BY u.id ORDER BY completed DESC, u.name LIMIT 5`
    );
    res.json({ topDonors: donors.rows, topVolunteers: volunteers.rows });
  } catch (error) {
    serverError(res, error);
  }
};
