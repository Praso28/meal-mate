const { serverError } = require('../utils/http');
const User = require('../models/user');
const { generateToken, comparePassword } = require('../utils/auth');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

function publicUser(user) {
    return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        phone: user.phone,
        address: user.address,
        city: user.city,
        state: user.state,
        zip_code: user.zip_code,
        organization_name: user.organization_name,
        organization_type: user.organization_type,
    };
}

const register = async (req, res) => {
    try {
        const { email, password, name, role } = req.body;

        if (!name || !String(name).trim() || String(name).length > 100) {
            return res.status(400).json({ success: false, error: 'Name is required (up to 100 characters)' });
        }
        if (!email || !EMAIL_RE.test(email) || email.length > 100) {
            return res.status(400).json({ success: false, error: 'A valid email address is required' });
        }
        if (!password || String(password).length < MIN_PASSWORD) {
            return res.status(400).json({ success: false, error: `Password must be at least ${MIN_PASSWORD} characters` });
        }
        // Nobody can sign themselves up as an admin.
        if (!User.SELF_SERVICE_ROLES.includes(role)) {
            return res.status(400).json({ success: false, error: 'Role must be donor, volunteer or foodbank' });
        }
        if (await User.findByEmail(email)) {
            return res.status(409).json({ success: false, error: 'An account with this email already exists' });
        }

        const user = await User.create({ ...req.body, name: String(name).trim(), role });
        res.status(201).json({ success: true, token: generateToken(user), user: publicUser(user) });
    } catch (error) {
        serverError(res, error);
    }
};

const login = async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = email && password ? await User.findByEmailWithPassword(email) : null;

        if (!user || !(await comparePassword(String(password), user.password))) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        if (user.is_active === false) {
            return res.status(403).json({ success: false, error: 'This account has been deactivated' });
        }

        res.json({ success: true, token: generateToken(user), user: publicUser(user) });
    } catch (error) {
        serverError(res, error);
    }
};

const me = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) return res.status(404).json({ success: false, error: 'User not found' });
        res.json({ success: true, user: publicUser(user) });
    } catch (error) {
        serverError(res, error);
    }
};

const updateProfile = async (req, res) => {
    try {
        const { name, phone, address, city, state, zip_code } = req.body;
        const updatedUser = await User.update(req.user.id, { name, phone, address, city, state, zip_code });

        if (!updatedUser) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }
        res.json({ success: true, user: publicUser(updatedUser) });
    } catch (error) {
        serverError(res, error);
    }
};

const changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (!newPassword || String(newPassword).length < MIN_PASSWORD) {
            return res.status(400).json({ success: false, error: `Password must be at least ${MIN_PASSWORD} characters` });
        }

        const user = await User.findByIdWithPassword(req.user.id);
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }
        // Shared demo logins must keep working for every visitor.
        if (process.env.SEED_DEMO === 'true' && user.email.endsWith('@demo.mealmate.app')) {
            return res.status(403).json({ success: false, error: 'Demo account passwords cannot be changed' });
        }
        if (!currentPassword || !(await comparePassword(String(currentPassword), user.password))) {
            return res.status(401).json({ success: false, error: 'Current password is incorrect' });
        }

        await User.updatePassword(req.user.id, String(newPassword));
        res.json({ success: true, message: 'Password updated successfully' });
    } catch (error) {
        serverError(res, error);
    }
};

module.exports = { register, login, me, updateProfile, changePassword };
