# RuleCraft AI (LJ Result Engine)

Academic regulations engine, exam result processor, and policy simulator custom-tailored for **LJ University (Lok Jagruti Kendra)**.

## Tech Stack
- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, React Router 7, React Hook Form + Zod, Recharts, Lucide Icons
- **Backend**: Node.js, Express, TypeScript, Prisma ORM, PostgreSQL (via embedded-postgres)
- **AI & Tools**: Google Gemini API (`@google/generative-ai`), PDFKit, QRCode, Vitest

## Key Commands
- **Install dependencies**: `npm install`
- **Start local database**: `node scripts/local-db.mjs start` *(runs embedded Postgres on port 55432)*
- **Run backend dev server**: `npm run dev --workspace=backend` *(runs on `http://localhost:4000`)*
- **Run frontend dev server**: `npm run dev --workspace=frontend` *(runs on `http://localhost:5173`)*
- **Database migrate/generate**: `npm run db:migrate --workspace=backend` && `npm run db:generate --workspace=backend`
- **Run tests**: `npm run test --workspace=frontend`
- **Type-check frontend**: `npx tsc -b --noEmit` *(in `frontend/`)*
- **Build production**: `npm run build`

## Project Structure
- `backend/src/modules/` - Modular feature domains (academic, ai, auth, regulations, results, rules, students, users)
- `backend/src/config/` - Prisma client, environment loader, and JWT settings
- `backend/prisma/` - Database schema (`schema.prisma`) and seed scripts
- `frontend/src/features/` - Feature views (dashboard, regulations, gradebook, results, students, users, academic-structure)
- `frontend/src/layouts/` - Application layout, LJ University branding, navigation sidebar
- `frontend/src/api/` - Axios/Fetch client adapters and strongly-typed API wrappers
- `scripts/` - Local embedded Postgres lifecycle (`local-db.mjs`)

## Credentials & Accounts
- Universal password for all demo accounts: `Demo@1234`
- Super Admin: `aarav.kulkarni@rulecraft.edu`
- See `ROLES_AND_CREDENTIALS.txt` for all department HOD, Faculty, and Student accounts.

## Coding Conventions
- **Naming**: PascalCase for React components/files; camelCase for functions/variables; UPPER_CASE for constants.
- **Style**: Strict TypeScript; prefer async/await; keep components modular and cleanly styled with Tailwind CSS.
- **Institutions**: Exclusive to **LJ University** (do not introduce multi-tenant org switchers).
- **Navigation**: Regulations, Rule Engine, and Simulator are consolidated under `/regulations` (Regulation Studio).

## Rules & Gotchas
- Never commit `.env` files or hardcode API keys/secrets.
- Local Postgres runs on port `55432` (`postgresql://postgres:postgres@localhost:55432/rulecraft_ai?schema=public`).
- AI rule generator falls back to the internal NLP academic compiler if `GEMINI_API_KEY` is empty or rate-limited.
- Explain technical changes clearly and concisely.
