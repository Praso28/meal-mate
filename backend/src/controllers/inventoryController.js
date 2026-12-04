const { serverError } = require('../utils/http');
const Inventory = require('../models/inventory');

function pickFields(body) {
    const out = {};
    for (const key of Inventory.EDITABLE) if (body[key] !== undefined) out[key] = body[key];
    return out;
}

function validate(data, { partial = false } = {}) {
    if (!partial || data.name !== undefined) {
        if (!data.name || !String(data.name).trim() || String(data.name).length > 100) return 'Item name is required';
    }
    if (!partial || data.quantity !== undefined) {
        const q = Number(data.quantity);
        if (!Number.isFinite(q) || q < 0) return 'Quantity must be zero or more';
    }
    if (!partial || data.unit !== undefined) {
        if (!data.unit || String(data.unit).length > 20) return 'Unit is required';
    }
    if (data.category_id !== undefined && data.category_id !== null && data.category_id !== ''
        && !Number.isInteger(Number(data.category_id))) return 'Invalid category';
    return null;
}

// Loads the item and makes sure it belongs to the signed-in food bank.
async function loadOwnItem(req, res) {
    const item = await Inventory.findById(req.params.id);
    if (!item || item.foodbank_id !== req.user.id) {
        res.status(404).json({ success: false, error: 'Inventory item not found' });
        return null;
    }
    return item;
}

const getAllInventoryItems = async (req, res) => {
    try {
        res.json(await Inventory.findByFoodbank(req.user.id));
    } catch (error) {
        serverError(res, error);
    }
};

const createInventoryItem = async (req, res) => {
    try {
        const data = pickFields(req.body);
        const invalid = validate(data);
        if (invalid) return res.status(400).json({ success: false, error: invalid });
        res.status(201).json(await Inventory.create(req.user.id, data));
    } catch (error) {
        if (error.code === '23503') return res.status(400).json({ success: false, error: 'Invalid category' });
        serverError(res, error);
    }
};

const getInventoryItem = async (req, res) => {
    try {
        const item = await loadOwnItem(req, res);
        if (item) res.json(item);
    } catch (error) {
        serverError(res, error);
    }
};

const updateInventoryItem = async (req, res) => {
    try {
        if (!(await loadOwnItem(req, res))) return;
        const data = pickFields(req.body);
        const invalid = validate(data, { partial: true });
        if (invalid) return res.status(400).json({ success: false, error: invalid });
        res.json(await Inventory.update(req.params.id, data));
    } catch (error) {
        if (error.code === '23503') return res.status(400).json({ success: false, error: 'Invalid category' });
        serverError(res, error);
    }
};

const deleteInventoryItem = async (req, res) => {
    try {
        if (!(await loadOwnItem(req, res))) return;
        await Inventory.delete(req.params.id);
        res.json({ success: true });
    } catch (error) {
        serverError(res, error);
    }
};

const getLowStockItems = async (req, res) => {
    try {
        const threshold = Math.max(0, Number(req.query.threshold) || 10);
        res.json(await Inventory.getLowStockItems(req.user.id, threshold));
    } catch (error) {
        serverError(res, error);
    }
};

const getExpiringItems = async (req, res) => {
    try {
        const days = Math.min(365, Math.max(0, parseInt(req.query.days, 10) || 7));
        res.json(await Inventory.getExpiringItems(req.user.id, days));
    } catch (error) {
        serverError(res, error);
    }
};

const getInventoryStats = async (req, res) => {
    try {
        res.json(await Inventory.getInventoryStats(req.user.id));
    } catch (error) {
        serverError(res, error);
    }
};

const getCategoryBreakdown = async (req, res) => {
    try {
        res.json(await Inventory.getCategoryBreakdown(req.user.id));
    } catch (error) {
        serverError(res, error);
    }
};

const getFoodCategories = async (req, res) => {
    try {
        res.json(await Inventory.getFoodCategories());
    } catch (error) {
        serverError(res, error);
    }
};

module.exports = {
    getAllInventoryItems,
    createInventoryItem,
    getInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
    getLowStockItems,
    getExpiringItems,
    getInventoryStats,
    getCategoryBreakdown,
    getFoodCategories,
};
