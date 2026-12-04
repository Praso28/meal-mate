const db = require('../config/db');
const bcrypt = require('bcryptjs');

const VALID_ROLES = ['donor', 'volunteer', 'foodbank', 'admin'];
// Roles anyone can sign up as. Admin accounts are created by an admin or by migrate.js.
const SELF_SERVICE_ROLES = ['donor', 'volunteer', 'foodbank'];

// Every column except the password hash, so it never leaves the server.
const PUBLIC_COLUMNS = `id, email, role, name, phone, address, city, state, zip_code,
    organization_name, organization_type, is_active, created_at, updated_at`;

class User {
    static async create({ email, password, role, name, address, phone, city, state, zip_code, organization_name, organization_type }) {
        if (!VALID_ROLES.includes(role)) {
            throw new Error('Invalid role specified');
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const query = `
            INSERT INTO users (email, password, role, name, address, phone, city, state, zip_code,
                               organization_name, organization_type)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING ${PUBLIC_COLUMNS}
        `;
        const values = [email.toLowerCase().trim(), hashedPassword, role, name, address || null, phone || null,
            city || null, state || null, zip_code || null, organization_name || null, organization_type || null];
        const { rows } = await db.query(query, values);
        const user = rows[0];

        if (role === 'foodbank') {
            await db.query(
                `INSERT INTO food_banks (user_id, capacity) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING`,
                [user.id]
            );
        }
        return user;
    }

    // Includes the password hash. Use only for checking credentials.
    static async findByEmailWithPassword(email) {
        const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [String(email || '').toLowerCase().trim()]);
        return rows[0];
    }

    // Includes the password hash. Use only for checking credentials.
    static async findByIdWithPassword(id) {
        const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [id]);
        return rows[0];
    }

    static async findByEmail(email) {
        const { rows } = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE email = $1`, [String(email || '').toLowerCase().trim()]);
        return rows[0];
    }

    static async findById(id) {
        const { rows } = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
        return rows[0];
    }

    static async findByRole(role) {
        if (!VALID_ROLES.includes(role)) {
            throw new Error('Invalid role specified');
        }
        const { rows } = await db.query(
            `SELECT ${PUBLIC_COLUMNS} FROM users WHERE role = $1 AND is_active = true ORDER BY name`,
            [role]
        );
        return rows;
    }

    static async update(id, userData) {
        const { name, phone, address, city, state, zip_code } = userData;

        const query = `
            UPDATE users
            SET name = COALESCE($1, name),
                phone = COALESCE($2, phone),
                address = COALESCE($3, address),
                city = COALESCE($4, city),
                state = COALESCE($5, state),
                zip_code = COALESCE($6, zip_code),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $7
            RETURNING ${PUBLIC_COLUMNS}
        `;

        const values = [name, phone, address, city, state, zip_code, id];
        const { rows } = await db.query(query, values);
        return rows[0];
    }

    // Admin-only: can also change email, role and whether the account is active.
    static async adminUpdate(id, userData) {
        const { name, email, role, phone, address, city, state, zip_code, is_active } = userData;
        if (role !== undefined && !VALID_ROLES.includes(role)) {
            throw new Error('Invalid role specified');
        }
        const query = `
            UPDATE users
            SET name = COALESCE($1, name),
                email = COALESCE($2, email),
                role = COALESCE($3, role),
                phone = COALESCE($4, phone),
                address = COALESCE($5, address),
                city = COALESCE($6, city),
                state = COALESCE($7, state),
                zip_code = COALESCE($8, zip_code),
                is_active = COALESCE($9, is_active),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $10
            RETURNING ${PUBLIC_COLUMNS}
        `;
        const values = [name, email ? email.toLowerCase().trim() : null, role, phone, address, city, state, zip_code,
            typeof is_active === 'boolean' ? is_active : null, id];
        const { rows } = await db.query(query, values);
        return rows[0];
    }

    static async updatePassword(id, newPassword) {
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        const { rows } = await db.query(
            'UPDATE users SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id',
            [hashedPassword, id]
        );
        return rows[0];
    }

    static async findAll() {
        const { rows } = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY created_at DESC`);
        return rows;
    }

    static async delete(id) {
        // food_banks rows belong to the user; anything else that references them blocks the delete.
        return db.transaction(async (client) => {
            await client.query('DELETE FROM food_banks WHERE user_id = $1', [id]);
            await client.query('DELETE FROM notifications WHERE user_id = $1', [id]);
            const { rows } = await client.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
            return rows[0];
        });
    }

    static async getStats() {
        const query = `
            SELECT
                COUNT(*) as total_users,
                COUNT(CASE WHEN role = 'donor' THEN 1 END) as donor_count,
                COUNT(CASE WHEN role = 'volunteer' THEN 1 END) as volunteer_count,
                COUNT(CASE WHEN role = 'foodbank' THEN 1 END) as foodbank_count,
                COUNT(CASE WHEN role = 'admin' THEN 1 END) as admin_count,
                (SELECT COUNT(DISTINCT volunteer_id) FROM donations WHERE volunteer_id IS NOT NULL) as assigned_volunteer_count
            FROM users
        `;
        const { rows } = await db.query(query);
        return rows[0];
    }
}

User.VALID_ROLES = VALID_ROLES;
User.SELF_SERVICE_ROLES = SELF_SERVICE_ROLES;

module.exports = User;
