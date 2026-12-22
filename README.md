# Checkline - To-Do List Web App

A secure, accessible to-do list app with user accounts, server-side persistence, due dates, drag-and-drop reordering, dark mode, and CI tests. Hosted on Render with PostgreSQL.

- Repository: https://github.com/LizMiringu-1799/to_do_app

## Features

- Accounts and sessions: sign up with email or username and password, log in, log out, persistent server-side cookie sessions (HttpOnly, SameSite=Lax, Secure in production), clear errors for empty fields, wrong credentials, and duplicate accounts.
- Lists: create, rename, and delete lists. Each list shows its open item count.
- Items: add, inline-edit text and due dates, mark done or not done, delete items. Completed items are struck through and moved below open items.
- Due dates: optional due dates with visual and screen-reader indicators for overdue, today, and upcoming items.
- Drag-and-drop reordering: reorder items via pointer, touch, or keyboard, persisted on the server in a transaction.
- Accessibility: full keyboard navigation, linked form labels and error alerts, focus-trapped confirmation modal, live status announcements, skip link, and reduced-motion support.
- Dark mode: light and dark theme toggle with system-preference default and local persistence.
- Security: passwords hashed with scrypt and random salt, SHA-256 hashed session tokens, strict user_id ownership on every query, UUID IDs, Helmet CSP headers, rate limiting on /api/auth, CSRF Origin checks, and Zod request validation.

## Tech Stack

- Frontend: React 19, TypeScript, Vite, @dnd-kit, lucide-react
- Backend: Node.js 22, Express 4, TypeScript, Zod, Helmet
- Database: PostgreSQL in production, SQLite locally and in CI
- Testing and CI: Vitest, Supertest, React Testing Library, GitHub Actions
- Hosting: Render

## Local Development

```bash
npm install
npm run dev
```

- Frontend dev server: http://localhost:5173 (proxies /api to port 3000)
- Backend API server: http://localhost:3000

## Environment Variables

See .env.example.

| Variable | Description | Default |
| --- | --- | --- |
| PORT | HTTP port | 3000 |
| NODE_ENV | development, test, or production | development |
| DATABASE_URL | PostgreSQL connection string | unset (uses SQLite) |
| DATABASE_PATH | SQLite file path when DATABASE_URL is unset | ./data/todo.db |
| COOKIE_SECURE | Force Secure cookie flag | true in production |
| ALLOWED_ORIGINS | Comma-separated allowed origins for CSRF checks | request host |
| SESSION_TTL_DAYS | Session lifetime in days | 7 |

## Testing and Build

```bash
npm run typecheck
npm test
npm run build
npm start
```

## Deployment

The app is deployed on Render. A render.yaml blueprint provisions a free PostgreSQL database and a Node web service from this repository. The web service builds with `npm run build` and starts with `npm start`. DATABASE_URL is wired automatically from the Render Postgres service.
