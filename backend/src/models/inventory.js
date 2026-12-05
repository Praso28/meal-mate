const db = require('../config/db');

const SELECT_ITEM = `
    SELECT i.*, c.name AS category_name
    FROM inventory i
    LEFT JOIN food_categories c ON c.id = i.category_id
`;

const EDITABLE = ['name', 'description', 'category_id', 'quantity', 'unit', 'expiry_date',
    'minimum_stock_level', 'maximum_stock_level', 'storage_location'];

class Inventory {
    static EDITABLE = EDITABLE;

    static async create(foodbankId, data) {
        const { rows } = await db.query(
            `INSERT INTO inventory (foodbank_id, name, description, category_id, quantity, unit, expiry_date,
                                    minimum_stock_level, maximum_stock_level, storage_location)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             RETURNING id`,
            [foodbankId, data.name, data.description ?? null, data.category_id ?? null, data.quantity, data.unit,
                data.expiry_date || null, data.minimum_stock_level ?? null, data.maximum_stock_level ?? null,
                data.storage_location ?? null]
        );
        return Inventory.findById(rows[0].id);
    }

    static async findByFoodbank(foodbankId) {
        const { rows } = await db.query(`${SELECT_ITEM} WHERE i.foodbank_id = $1 ORDER BY i.name`, [foodbankId]);
        return rows;
    }

    static async findById(id) {
        const { rows } = await db.query(`${SELECT_ITEM} WHERE i.id = $1`, [id]);
        return rows[0];
    }

    // Only the listed fields can change; anything not provided keeps its value.
    static async update(id, data) {
        const sets = [];
        const values = [];
        for (const key of EDITABLE) {
            if (data[key] !== undefined) {
                values.push(data[key] === '' ? null : data[key]);
                sets.push(`${key} = $${values.length}`);
            }
        }
        if (sets.length) {
            values.push(id);
            await db.query(
                `UPDATE inventory SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = $${values.length}`,
                values
            );
        }
        return Inventory.findById(id);
    }

    static async delete(id) {
        return db.transaction(async (client) => {
            await client.query('DELETE FROM inventory_transactions WHERE inventory_id = $1', [id]);
            const { rows } = await client.query('DELETE FROM inventory WHERE id = $1 RETURNING id', [id]);
            return rows[0];
        });
    }

    static async getLowStockItems(foodbankId, threshold = 10) {
        // An item is low when below its own minimum level, or below the threshold if it has none.
        const { rows } = await db.query(
            `${SELECT_ITEM}
             WHERE i.foodbank_id = $1 AND i.quantity <= COALESCE(i.minimum_stock_level, $2)
             ORDER BY i.quantity ASC`,
            [foodbankId, threshold]
        );
        return rows;
    }

    static async getExpiringItems(foodbankId, days = 7) {
        const { rows } = await db.query(
            `${SELECT_ITEM}
             WHERE i.foodbank_id = $1
               AND i.expiry_date IS NOT NULL
               AND i.expiry_date <= CURRENT_DATE + $2::int
             ORDER BY i.expiry_date ASC`,
            [foodbankId, days]
        );
        return rows;
    }

    static async getInventoryStats(foodbankId) {
        const { rows } = await db.query(
            `SELECT
                COUNT(*) as total_items,
                COALESCE(SUM(quantity), 0) as total_quantity,
                COUNT(CASE WHEN quantity <= COALESCE(minimum_stock_level, 10) THEN 1 END) as low_stock_count,
                COUNT(CASE WHEN expiry_date <= CURRENT_DATE + 7 AND expiry_date >= CURRENT_DATE THEN 1 END) as expiring_soon_count
             FROM inventory
             WHERE foodbank_id = $1`,
            [foodbankId]
        );
        return rows[0];
    }

    static async getCategoryBreakdown(foodbankId) {
        const { rows } = await db.query(
            `SELECT COALESCE(c.name, 'Uncategorized') AS category,
                    COUNT(*) AS item_count,
                    SUM(i.quantity) AS total_quantity
             FROM inventory i
             LEFT JOIN food_categories c ON c.id = i.category_id
             WHERE i.foodbank_id = $1
             GROUP BY 1
             ORDER BY total_quantity DESC`,
            [foodbankId]
        );
        return rows;
    }

    static async getFoodCategories() {
        const { rows } = await db.query('SELECT id, name, description FROM food_categories ORDER BY name');
        return rows;
    }
}

module.exports = Inventory;
