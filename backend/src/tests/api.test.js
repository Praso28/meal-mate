const request = require('supertest');
const db = require('../utils/db');
const { migrate } = require('../migrate');
const { createApp } = require('../app');

const app = createApp();
const tokens = {};

async function login(email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.token;
}

const as = (role) => ({ Authorization: `Bearer ${tokens[role]}` });

beforeAll(async () => {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ log: () => {} });
  // Running it twice must be harmless.
  await migrate({ log: () => {} });
  tokens.admin = await login('admin@test.local', 'admin-password');
  tokens.donor = await login('donor@demo.mealmate.app', 'demo-password');
  tokens.volunteer = await login('volunteer@demo.mealmate.app', 'demo-password');
  tokens.foodbank = await login('foodbank@demo.mealmate.app', 'demo-password');
});

afterAll(() => db.pool.end());

describe('health', () => {
  it('reports the database as reachable', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok' });
  });
});

describe('auth', () => {
  it('registers a donor and returns a token', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'New Donor', email: 'New.Donor@Example.com', password: 'longenough', role: 'donor',
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('new.donor@example.com');
    expect(res.body.user.password).toBeUndefined();
  });

  it('rejects signing up as an admin', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Sneaky', email: 'sneaky@example.com', password: 'longenough', role: 'admin',
    });
    expect(res.status).toBe(400);
  });

  it('rejects duplicate emails, short passwords and bad emails', async () => {
    const base = { name: 'X', role: 'donor' };
    expect((await request(app).post('/api/auth/register').send({ ...base, email: 'new.donor@example.com', password: 'longenough' })).status).toBe(409);
    expect((await request(app).post('/api/auth/register').send({ ...base, email: 'a@b.co', password: 'short' })).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send({ ...base, email: 'not-an-email', password: 'longenough' })).status).toBe(400);
  });

  it('rejects wrong passwords and missing tokens', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'nope' })).status).toBe(401);
    expect((await request(app).get('/api/donations')).status).toBe(401);
    expect((await request(app).get('/api/donations').set('Authorization', 'Bearer garbage')).status).toBe(401);
  });

  it('never returns password hashes', async () => {
    for (const path of ['/api/admin/users', '/api/admin/users/2', '/api/users/foodbanks', '/api/auth/me']) {
      const res = await request(app).get(path).set(as('admin'));
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toMatch(/"password"/);
    }
  });
});

describe('donation lifecycle', () => {
  let donationId;
  let foodbankId;

  it('lists food banks for the donor form', async () => {
    const res = await request(app).get('/api/users/foodbanks').set(as('donor'));
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(1);
    foodbankId = res.body[0].id;
  });

  it('validates new donations', async () => {
    const res = await request(app).post('/api/donations').set(as('donor')).send({ title: '', quantity: -1, unit: 'kg' });
    expect(res.status).toBe(400);
  });

  it('only lets donors create donations', async () => {
    const res = await request(app).post('/api/donations').set(as('volunteer')).send({ title: 'x', quantity: 1, unit: 'kg' });
    expect(res.status).toBe(403);
  });

  it('creates a donation with categories', async () => {
    const res = await request(app).post('/api/donations').set(as('donor')).send({
      title: 'Test rice', quantity: 10, unit: 'kg', foodbank_id: foodbankId, categories: [3, '4', 'x'],
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
    donationId = res.body.id;
    const cats = await db.query('SELECT category_id FROM donation_categories WHERE donation_id = $1 ORDER BY 1', [donationId]);
    expect(cats.rows.map((r) => r.category_id)).toEqual([3, 4]);
  });

  it('stops donors from changing status or volunteer through edit', async () => {
    const res = await request(app).put(`/api/donations/${donationId}`).set(as('donor'))
      .send({ title: 'Test rice (edited)', status: 'completed', volunteer_id: 3 });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Test rice (edited)');
    expect(res.body.status).toBe('pending');
    expect(res.body.volunteer_id).toBeNull();
  });

  it('stops donors from marking a donation completed', async () => {
    const res = await request(app).put(`/api/donations/${donationId}/status`).set(as('donor')).send({ status: 'completed' });
    expect(res.status).toBe(403);
  });

  it('lets a volunteer claim it once', async () => {
    const res = await request(app).post(`/api/donations/${donationId}/assign`).set(as('volunteer'));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('assigned');
    const again = await request(app).post(`/api/donations/${donationId}/assign`).set(as('volunteer'));
    expect(again.status).toBe(400);
  });

  it('moves through in transit to completed and notifies the donor', async () => {
    let res = await request(app).put(`/api/donations/${donationId}/status`).set(as('volunteer')).send({ status: 'completed' });
    expect(res.status).toBe(400);
    res = await request(app).put(`/api/donations/${donationId}/status`).set(as('volunteer')).send({ status: 'in_transit' });
    expect(res.status).toBe(200);
    res = await request(app).put(`/api/donations/${donationId}/status`).set(as('volunteer')).send({ status: 'completed' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('completed');

    const notes = await request(app).get('/api/notifications').set(as('donor'));
    expect(notes.body.data.some((n) => n.title === 'Donation Completed')).toBe(true);
  });

  it('hides other donors\' donations', async () => {
    const other = await request(app).post('/api/auth/login').send({ email: 'new.donor@example.com', password: 'longenough' });
    const res = await request(app).get(`/api/donations/${donationId}`).set('Authorization', `Bearer ${other.body.token}`);
    expect(res.status).toBe(404);
  });

  it('returns 404 for non-numeric ids', async () => {
    expect((await request(app).get('/api/donations/abc').set(as('admin'))).status).toBe(404);
  });
});

describe('inventory', () => {
  let itemId;

  it('is only for food banks', async () => {
    expect((await request(app).get('/api/inventory').set(as('donor'))).status).toBe(403);
  });

  it('supports create, read, update and delete', async () => {
    let res = await request(app).post('/api/inventory').set(as('foodbank'))
      .send({ name: 'Oats', category_id: 3, quantity: 12, unit: 'kg', storage_location: 'Shelf A' });
    expect(res.status).toBe(201);
    expect(res.body.category_name).toBe('Grains');
    itemId = res.body.id;

    res = await request(app).put(`/api/inventory/${itemId}`).set(as('foodbank')).send({ quantity: 5 });
    expect(res.status).toBe(200);
    expect(Number(res.body.quantity)).toBe(5);
    expect(res.body.name).toBe('Oats');

    res = await request(app).get(`/api/inventory/${itemId}`).set(as('foodbank'));
    expect(res.status).toBe(200);

    res = await request(app).delete(`/api/inventory/${itemId}`).set(as('foodbank'));
    expect(res.status).toBe(200);
    expect((await request(app).get(`/api/inventory/${itemId}`).set(as('foodbank'))).status).toBe(404);
  });

  it('rejects invalid items', async () => {
    const res = await request(app).post('/api/inventory').set(as('foodbank')).send({ name: '', quantity: 'lots' });
    expect(res.status).toBe(400);
  });

  it('treats days as a number, not SQL', async () => {
    const res = await request(app).get("/api/inventory/expiring?days=7'%20days';DROP%20TABLE%20users;--").set(as('foodbank'));
    expect(res.status).toBe(200);
    expect((await db.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n).toBeGreaterThan(0);
  });
});

describe('demo accounts', () => {
  it('are listed for the landing page and cannot have their password changed', async () => {
    const demo = await request(app).get('/api/demo');
    expect(demo.body.enabled).toBe(true);
    expect(demo.body.accounts).toHaveLength(3);
    const res = await request(app).post('/api/auth/change-password').set(as('donor'))
      .send({ currentPassword: 'demo-password', newPassword: 'something-else' });
    expect(res.status).toBe(403);
  });
});

describe('admin', () => {
  it('is admin only', async () => {
    expect((await request(app).get('/api/admin/users').set(as('donor'))).status).toBe(403);
  });

  it('can deactivate a user, which blocks their existing token', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Temp', email: 'temp@example.com', password: 'longenough', role: 'volunteer',
    });
    const res = await request(app).put(`/api/admin/users/${reg.body.user.id}`).set(as('admin')).send({ is_active: false });
    expect(res.status).toBe(200);
    expect(res.body.is_active).toBe(false);
    const blocked = await request(app).get('/api/donations').set('Authorization', `Bearer ${reg.body.token}`);
    expect(blocked.status).toBe(401);
  });

  it('cannot delete itself', async () => {
    const me = await request(app).get('/api/auth/me').set(as('admin'));
    expect((await request(app).delete(`/api/admin/users/${me.body.user.id}`).set(as('admin'))).status).toBe(400);
  });

  it('saves settings with validation', async () => {
    let res = await request(app).put('/api/admin/settings').set(as('admin')).send({ max_donation_days: 500 });
    expect(res.status).toBe(400);
    res = await request(app).put('/api/admin/settings').set(as('admin')).send({ system_name: 'MealMate Pune', max_donation_days: 14 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ system_name: 'MealMate Pune', max_donation_days: '14' });
  });

  it('can reset a user password', async () => {
    const users = await request(app).get('/api/admin/users').set(as('admin'));
    const target = users.body.find((u) => u.email === 'new.donor@example.com');
    const res = await request(app).put(`/api/admin/users/${target.id}`).set(as('admin')).send({ password: 'brand-new-pass' });
    expect(res.status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: 'new.donor@example.com', password: 'brand-new-pass' })).status).toBe(200);
  });

  it('lists top donors and volunteers', async () => {
    const res = await request(app).get('/api/admin/stats/leaderboard').set(as('admin'));
    expect(res.status).toBe(200);
    expect(res.body.topDonors[0].name).toBe('Demo Donor');
    expect(res.body.topVolunteers[0].name).toBe('Demo Volunteer');
  });

  it('reports stats', async () => {
    const res = await request(app).get('/api/admin/stats').set(as('admin'));
    expect(res.status).toBe(200);
    expect(res.body.totalDonations).toBeGreaterThan(0);
  });
});
