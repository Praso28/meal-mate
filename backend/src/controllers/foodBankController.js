const { serverError } = require('../utils/http');
const Donation = require('../models/donation');
const Inventory = require('../models/inventory');
const User = require('../models/user');
const db = require('../config/db');

const FOODBANK_QUERY = `
    SELECT u.id, u.name, u.email, u.phone, u.address, u.city, u.state, u.zip_code,
           u.organization_name, u.organization_type,
           fb.capacity, fb.current_stock, fb.storage_type
    FROM users u
    LEFT JOIN food_banks fb ON fb.user_id = u.id
    WHERE u.role = 'foodbank' AND u.is_active = true
`;

const getAllFoodBanks = async (req, res) => {
    try {
        const { rows } = await db.query(`${FOODBANK_QUERY} ORDER BY u.name`);
        res.json(rows);
    } catch (error) {
        serverError(res, error);
    }
};

const getFoodBank = async (req, res) => {
    try {
        const { rows } = await db.query(`${FOODBANK_QUERY} AND u.id = $1`, [req.params.id]);
        if (!rows[0]) return res.status(404).json({ success: false, error: 'Food bank not found' });
        res.json(rows[0]);
    } catch (error) {
        serverError(res, error);
    }
};

/**
 * Get food bank statistics
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
const getFoodBankStats = async (req, res) => {
    try {
        // Get food bank-specific statistics
        const foodbankId = req.user.id;

        // Get donation statistics
        const donationStats = await Donation.getFoodBankStats(foodbankId);

        // Get inventory statistics
        const inventoryStats = await Inventory.getInventoryStats(foodbankId);

        // Get low stock items count
        const lowStockItems = await Inventory.getLowStockItems(foodbankId);

        const { rows: fbRows } = await db.query('SELECT capacity FROM food_banks WHERE user_id = $1', [foodbankId]);
        const capacity = fbRows[0] ? fbRows[0].capacity : 0;

        // Get incoming donations (assigned to this food bank but not completed)
        const incomingDonations = await Donation.findByFoodBankAndStatus(foodbankId, 'assigned');
        const inTransitDonations = await Donation.findByFoodBankAndStatus(foodbankId, 'in_transit');

        // Combine the statistics
        const stats = {
            inventoryItems: parseInt(inventoryStats?.total_items) || 0,
            incomingDonations: (incomingDonations?.length || 0) + (inTransitDonations?.length || 0),
            lowStockItems: lowStockItems?.length || 0,
            // Percentage of storage in use (inventory quantity vs. declared capacity).
            storageCapacity: Number(capacity) > 0
                ? Math.min(100, Math.round((Number(inventoryStats?.total_quantity) || 0) / Number(capacity) * 100))
                : 0,
            totalDonations: parseInt(donationStats?.total_donations) || 0,
            pendingDonations: parseInt(donationStats?.pending_donations) || 0,
            completedDonations: parseInt(donationStats?.completed_donations) || 0,
            assignedVolunteers: parseInt(donationStats?.assigned_volunteers) || 0
        };

        res.json(stats);
    } catch (error) {
        serverError(res, error);
    }
};

/**
 * Get donation trends for a food bank
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
const getDonationTrends = async (req, res) => {
    try {
        const foodbankId = req.user.id;

        // Get donation trends by month
        const query = `
            SELECT
                DATE_TRUNC('month', created_at) as month,
                COUNT(*) as count
            FROM donations
            WHERE foodbank_id = $1
            GROUP BY month
            ORDER BY month
        `;
        const { rows } = await db.query(query, [foodbankId]);

        // Format the data for the frontend
        const trends = rows.map(row => ({
            month: new Date(row.month).toISOString().slice(0, 7), // Format as YYYY-MM
            count: parseInt(row.count)
        }));

        res.json(trends);
    } catch (error) {
        serverError(res, error);
    }
};

/**
 * Get all volunteers for a food bank to assign to donations
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
const getVolunteers = async (req, res) => {
    try {
        // Get all users with role 'volunteer'
        const query = `
            SELECT id, name, email, phone, role, created_at
            FROM users
            WHERE role = 'volunteer' AND is_active = true
            ORDER BY name
        `;
        const { rows } = await db.query(query);

        res.json(rows);
    } catch (error) {
        serverError(res, error);
    }
};

module.exports = {
    getAllFoodBanks,
    getFoodBank,
    getFoodBankStats,
    getDonationTrends,
    getVolunteers
};