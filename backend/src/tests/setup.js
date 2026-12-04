// Integration tests run against a real PostgreSQL database.
// Point DATABASE_URL (or DB_*) at a throwaway database: the tests wipe it.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-jest-only';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'admin-password';
process.env.SEED_DEMO = 'true';
process.env.DEMO_PASSWORD = 'demo-password';
process.env.AUTH_RATE_LIMIT = '1000';
