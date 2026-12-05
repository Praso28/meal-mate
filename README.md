# MealMate

[![Web app](https://github.com/Praso28/meal-mate/actions/workflows/web.yml/badge.svg)](https://github.com/Praso28/meal-mate/actions/workflows/web.yml)

MealMate connects food donors with volunteers and food banks so surplus food reaches people who need it.

- **Donors** list surplus food, pick a food bank and track each donation.
- **Volunteers** claim pending donations and mark them picked up and delivered.
- **Food banks** manage inventory (low stock, expiring items) and follow incoming donations.
- **Admins** manage users and settings, cancel or reassign donations, and export reports.

Everyone gets real-time notifications as donations move along.

**Live demo:** https://meal-mate-p2t3.onrender.com (free hosting, so the first load after a quiet period can take up to a minute)

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, Express, Socket.IO, JWT auth |
| Database | PostgreSQL |
| Desktop | Electron (see [Desktop app](#desktop-app)) |

In production the Express server also serves the built frontend, so the whole web app is one service plus a Postgres database.

## Run it locally

You need Node.js 20 or newer and PostgreSQL 12 or newer.

```bash
git clone https://github.com/Praso28/meal-mate.git
cd meal-mate

# Create an empty database
createdb mealmate

# Backend
cd backend
cp .env.example .env        # then set DB_PASSWORD and JWT_SECRET
npm install
npm run dev                 # creates the schema on first start, API on :3000

# Frontend (second terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173, proxies /api to :3000
```

The database schema is created automatically the first time the server starts, and later upgrades are applied on each start without touching existing data. You can also run it on its own with `npm run migrate`.

With `SEED_DEMO=true`, three demo accounts are created and listed on the landing page (password `demo1234` unless `DEMO_PASSWORD` is set):

| Role | Email |
| --- | --- |
| Donor | donor@demo.mealmate.app |
| Volunteer | volunteer@demo.mealmate.app |
| Food bank | foodbank@demo.mealmate.app |

In development an admin account `admin@mealmate.org` / `admin123` is created. In production you must set `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Tests

The backend tests are integration tests against a real PostgreSQL database. Point them at a throwaway database, because they wipe it:

```bash
createdb mealmate_test
cd backend
DATABASE_URL=postgres://postgres@localhost/mealmate_test npm test
```

The frontend is type-checked as part of `npm run build`. CI runs both, then builds the Docker image and checks that it starts and serves the app.

## Deploy

The repo includes a `Dockerfile` (builds the frontend, then runs the API serving it) and a Render Blueprint (`render.yaml`).

1. Create a PostgreSQL database, for example a free [Neon](https://neon.tech) project, and copy its connection string.
2. In Render, choose **New > Blueprint** and select this repository.
3. Fill in `DATABASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` when asked. `JWT_SECRET` is generated for you.

The app is healthy when `GET /api/health` returns `{"status":"ok","database":"ok"}`.

### Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes (or `DB_*`) | Postgres connection string |
| `JWT_SECRET` | yes | Token signing secret, 32+ characters in production |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | production | Admin account created on first start |
| `SEED_DEMO` | no | `true` to create demo accounts and sample data |
| `DEMO_PASSWORD` | no | Password for demo accounts (default `demo1234`) |
| `DB_SSL` | no | `true` to force TLS for the database connection |
| `CORS_ORIGIN` | no | Comma-separated origins allowed to call the API from elsewhere |
| `JWT_EXPIRES_IN` | no | Token lifetime (default `24h`) |
| `PORT` | no | HTTP port (default `3000`) |

## Security

- Passwords are hashed with bcrypt and never returned by the API.
- Public sign-up is limited to donor, volunteer and food bank roles. Admins are created by other admins or from `ADMIN_EMAIL`.
- Every request re-checks that the account still exists and is active, so deactivating a user takes effect immediately.
- Login and registration are rate limited; security headers come from Helmet.
- All SQL is parameterized. Production error responses do not include database or stack details.
- Demo account passwords cannot be changed, so the shared demo keeps working.

There is no email-based password reset. An admin can set a new password for a user from **Admin > Users**.

## API overview

All endpoints are under `/api` and, apart from auth, health and demo info, need an `Authorization: Bearer <token>` header.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PUT /auth/profile`, `POST /auth/change-password` |
| Donations | `GET/POST /donations`, `GET/PUT/DELETE /donations/:id`, `POST /donations/:id/assign`, `PUT /donations/:id/status`, `GET /donations/stats` |
| Volunteers | `GET /volunteer-assignments`, `GET /volunteer-assignments/stats` |
| Food banks | `GET /foodbanks`, `GET /foodbanks/:id`, `GET /foodbanks/stats`, `GET /foodbanks/donation-trends`, `GET /foodbanks/volunteers` |
| Inventory | `GET/POST /inventory`, `GET/PUT/DELETE /inventory/:id`, `GET /inventory/low-stock`, `/expiring`, `/stats`, `/categories`, `/food-categories` |
| Notifications | `GET /notifications`, `PATCH /notifications/:id`, `PATCH /notifications/mark-all-read` |
| Admin | `GET/POST /admin/users`, `GET/PUT/DELETE /admin/users/:id`, `GET /admin/donations`, `GET /admin/stats`, `/stats/donations`, `/stats/users`, `/stats/leaderboard`, `GET/PUT /admin/settings` |
| Other | `GET /health`, `GET /demo`, `GET /users/foodbanks`, `GET /dashboard/stats` |

## Desktop app

MealMate also ships as a desktop app (Windows installer, plus macOS and Linux builds from the same config). It bundles the API and the frontend, so users don't need Node.js. It does need a PostgreSQL database: on first launch a setup screen asks for the connection string (a local server or a hosted one such as Neon) and an admin account. Settings are saved in the app's user data folder.

**Download:** installers are attached to each [GitHub release](https://github.com/Praso28/meal-mate/releases). Every CI run also uploads the Windows installer as the `MealMate-Windows` artifact. The installer is not code-signed, so Windows SmartScreen shows a warning the first time it runs.

Build it yourself:

```bash
npm install          # desktop tooling at the repo root
npm run dist:win     # Windows installer in dist/ (run on Windows)
npm run dist:linux   # Linux AppImage
```

For development, `npm start` at the repo root runs the API, the Vite dev server and Electron together (set up `backend/.env` first).

To publish a release, push a tag such as `v1.0.0`. CI builds the installer and attaches it to the release.

## Project structure

```
backend/   Express API, models, migrations (src/migrate.js, src/db-schema.sql), tests
frontend/  React app (src/pages, src/components, src/services)
electron/  Desktop app (main process, first-run setup screen)
resources/ App icon
docs/      Database schema exports (CSV)
```

## License

[MIT](LICENSE)
