# Checkline — To-Do List Web App

A simple, secure, accessible to-do list web app with user accounts, server-side persistence, due dates, drag-and-drop reordering, dark mode, and CI tests.

- **Live URL:** _Add deployed URL here after publishing_
- **Repository:** https://github.com/LizMiringu-1799/to_do_app

## Features

- **Accounts & sessions:** Sign up with email or username and password, log in, log out, persistent server-side cookie sessions (`HttpOnly`, `SameSite=Lax`, `Secure` in production), clear errors for empty fields, wrong credentials, and duplicate accounts.
- **Lists:** Create, rename, and delete lists (with an accessible confirmation dialog). Each list displays its open item count.
- **Items:** Add, inline-edit text and due dates, mark done / not done (completed items are struck through and moved below open items), and delete items.
- **Due dates & overdue highlighting:** Pick optional due dates with clear visual and screen-reader indicators for overdue, today, and upcoming items.
- **Drag-and-drop reordering:** Reorder items via pointer, touch, or keyboard (`Space`/`Enter` + Arrow keys), persisted on the server inside a transaction.
- **Accessibility:** Full keyboard navigation, linked form labels and error alerts, focus-trapped confirmation modal, live status announcements, skip link, and reduced-motion support.
- **Dark mode:** Light/dark theme toggle with system-preference default and local persistence.
- **Security & data isolation:** Passwords hashed with `scrypt` + random salt (`timingSafeEqual`), SHA-256 hashed server-side session tokens, strict `user_id` ownership scoping on every query (cross-user access returns `404`), UUID IDs, Helmet CSP headers, rate limiting on `/api/auth`, CSRF Origin checks, and Zod request validation.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, `@dnd-kit`, `lucide-react`
- **Backend:** Node.js 22, Express 4, TypeScript, Zod, Helmet
- **Database:** PostgreSQL (`DATABASE_URL`) in production, SQLite (`better-sqlite3`) locally and in CI
- **Testing & CI:** Vitest, Supertest, React Testing Library, GitHub Actions (`.github/workflows/ci.yml`)

## Local Development

```bash
npm install
npm run dev
```

- Frontend dev server: http://localhost:5173 (proxies `/api` to port `3000`)
- Backend API server: http://localhost:3000

### Environment Variables

See [`.env.example`](.env.example).

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP port | `3000` |
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `DATABASE_URL` | PostgreSQL connection string (recommended in production) | _unset (uses SQLite)_ |
| `DATABASE_PATH` | SQLite file path when `DATABASE_URL` is unset | `./data/todo.db` |
| `COOKIE_SECURE` | Force `Secure` cookie flag | `true` in production |
| `ALLOWED_ORIGINS` | Comma-separated extra allowed origins for CSRF checks | request host |
| `SESSION_TTL_DAYS` | Session lifetime in days | `7` |

## Testing & Production Build

```bash
npm run typecheck
npm test
npm run build
npm start
```

## Deployment (Railway / Docker)

The repository includes a multi-stage [`Dockerfile`](Dockerfile) and [`railway.json`](railway.json).

1. Re-authenticate Railway CLI (`railway login`) or connect the GitHub repo in the Railway dashboard.
2. Add a PostgreSQL service so `DATABASE_URL` is provided automatically (or mount a persistent volume at `/app/data` for SQLite).
3. Deploy — Railway builds the image, runs `/api/health` checks, and exposes a public HTTPS URL.
