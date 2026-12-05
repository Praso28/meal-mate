/**
 * Database setup, safe to run on every start.
 *
 * 1. Creates the schema if the database is empty.
 * 2. Applies idempotent upgrades so older databases match the code.
 * 3. Ensures an admin account exists (ADMIN_EMAIL / ADMIN_PASSWORD).
 * 4. Optionally seeds demo accounts and donations (SEED_DEMO=true).
 *
 * Usage: node src/migrate.js
 */
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const db = require('./utils/db');

const UPGRADES = [
  // Donations are assigned directly to a volunteer and a food bank.
  'ALTER TABLE donations ADD COLUMN IF NOT EXISTS volunteer_id INTEGER REFERENCES users(id)',
  'ALTER TABLE donations ADD COLUMN IF NOT EXISTS foodbank_id INTEGER REFERENCES users(id)',
  'CREATE INDEX IF NOT EXISTS idx_donations_volunteer_id ON donations(volunteer_id)',
  'CREATE INDEX IF NOT EXISTS idx_donations_foodbank_id ON donations(foodbank_id)',
  // Child rows go with their donation when a donor deletes it.
  'ALTER TABLE donation_categories DROP CONSTRAINT IF EXISTS donation_categories_donation_id_fkey',
  'ALTER TABLE donation_categories ADD CONSTRAINT donation_categories_donation_id_fkey FOREIGN KEY (donation_id) REFERENCES donations(id) ON DELETE CASCADE',
];

const DEMO_USERS = [
  { name: 'Demo Donor', email: 'donor@demo.mealmate.app', role: 'donor', city: 'Pune' },
  { name: 'Demo Volunteer', email: 'volunteer@demo.mealmate.app', role: 'volunteer', city: 'Pune' },
  {
    name: 'Demo Food Bank', email: 'foodbank@demo.mealmate.app', role: 'foodbank', city: 'Pune',
    organization_name: 'Demo Community Food Bank', organization_type: 'Non-profit',
  },
];

async function tableExists(name) {
  const { rows } = await db.query('SELECT to_regclass($1) AS t', [`public.${name}`]);
  return rows[0].t !== null;
}

async function ensureUser({ name, email, role, password, city = null, organization_name = null, organization_type = null }) {
  const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length) return { id: existing.rows[0].id, created: false };
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await db.query(
    `INSERT INTO users (name, email, password, role, city, organization_name, organization_type, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true) RETURNING id`,
    [name, email, hash, role, city, organization_name, organization_type]
  );
  return { id: rows[0].id, created: true };
}

async function seedDemo() {
  const password = process.env.DEMO_PASSWORD || 'demo1234';
  const ids = {};
  for (const u of DEMO_USERS) {
    const { id, created } = await ensureUser({ ...u, password });
    ids[u.role] = id;
    if (created && u.role === 'foodbank') {
      await db.query(
        `INSERT INTO food_banks (user_id, capacity, current_stock, storage_type)
         VALUES ($1, 5000, 0, 'Refrigerated and dry storage') ON CONFLICT (user_id) DO NOTHING`,
        [id]
      );
    }
  }

  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM donations WHERE donor_id = $1', [ids.donor]);
  if (rows[0].n > 0) return;

  const donations = [
    ['Fresh vegetables from weekly market', 25, 'kg', 'pending', null, null],
    ['Packaged rice and lentils', 40, 'kg', 'assigned', ids.volunteer, ids.foodbank],
    ['Bakery surplus: bread loaves', 30, 'items', 'in_transit', ids.volunteer, ids.foodbank],
    ['Canned soups', 48, 'items', 'completed', ids.volunteer, ids.foodbank],
  ];
  for (const [title, quantity, unit, status, volunteerId, foodbankId] of donations) {
    await db.query(
      `INSERT INTO donations (donor_id, title, description, quantity, unit, expiry_date,
         pickup_address, pickup_city, status, volunteer_id, foodbank_id)
       VALUES ($1, $2, 'Demo donation', $3, $4, CURRENT_DATE + 5, '12 Demo Street', 'Pune', $5, $6, $7)`,
      [ids.donor, title, quantity, unit, status, volunteerId, foodbankId]
    );
  }

  const items = [
    ['Rice', 3, 120, 'kg', 14],
    ['Lentils', 3, 8, 'kg', 60],
    ['Milk', 5, 20, 'liters', 3],
    ['Apples', 1, 35, 'kg', 6],
  ];
  for (const [name, categoryId, quantity, unit, days] of items) {
    await db.query(
      `INSERT INTO inventory (foodbank_id, category_id, name, quantity, unit, expiry_date, storage_location)
       VALUES ($1, $2, $3, $4, $5, CURRENT_DATE + $6::int, 'Main store')`,
      [ids.foodbank, categoryId, name, quantity, unit, days]
    );
  }
}

async function migrate({ log = console.log } = {}) {
  if (!(await tableExists('users'))) {
    log('Empty database: creating schema');
    await db.query(fs.readFileSync(path.join(__dirname, 'db-schema.sql'), 'utf8'));
  }

  for (const sql of UPGRADES) await db.query(sql);

  const isProd = process.env.NODE_ENV === 'production';
  const adminEmail = process.env.ADMIN_EMAIL || (isProd ? null : 'admin@mealmate.org');
  const adminPassword = process.env.ADMIN_PASSWORD || (isProd ? null : 'admin123');
  if (adminEmail && adminPassword) {
    const { created } = await ensureUser({ name: 'Admin', email: adminEmail, role: 'admin', password: adminPassword });
    if (created) log(`Created admin account ${adminEmail}`);
  } else {
    log('ADMIN_EMAIL/ADMIN_PASSWORD not set: no admin account created');
  }

  if (process.env.SEED_DEMO === 'true') {
    await seedDemo();
    log('Demo accounts ready');
  }
}

module.exports = { migrate, DEMO_USERS };

if (require.main === module) {
  migrate()
    .then(() => {
      console.log('Database is up to date');
      return db.pool.end();
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}
