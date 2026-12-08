# Smart Expense Tracker

A portfolio-ready full-stack personal finance application. It includes JWT authentication, transaction management, CSV import, keyword categorization, budgets, recurring rules, multi-currency base conversion, summary analytics, and a receipt OCR demonstration stub.

> **Important:** This is an educational portfolio project. It does not connect to real banks, process payments, or provide financial advice. Exchange rates are demo rates and must be replaced with a trusted provider before real-world use.

## Stack
- React + Vite + Tailwind CSS + Recharts (PWA-ready frontend)
- Node.js + Express + Prisma + PostgreSQL
- JWT authentication, Zod validation, bcrypt password hashing
- node-cron recurring transaction worker
- Vitest + Supertest API tests

## Quick start (Windows PowerShell)

1. Install Node.js 20+ and Docker Desktop.
2. Extract this ZIP, open PowerShell in the extracted `Smart-Expense-Tracker` folder.
3. Create the environment file and start PostgreSQL:

```powershell
Copy-Item .env.example .env
docker compose up -d db
```

4. Install dependencies and create the database tables:

```powershell
npm install
npm install --prefix server
npm install --prefix client
npm run db:push --prefix server
npm run seed --prefix server
```

5. Start the API and frontend in two PowerShell windows:

```powershell
npm run dev --prefix server
```

```powershell
npm run dev --prefix client
```

Open **http://localhost:5173**. API health: **http://localhost:4000/health**.

Demo account (created by seed): `demo@example.com` / `DemoPass123!`

### Run everything with Docker
The Compose file starts PostgreSQL and the API. The React development server is intentionally run locally using the command above. For a production deployment, build the frontend and serve its `dist` folder through a static host or reverse proxy.

## API overview
All `/api` routes except `/auth/register` and `/auth/login` require `Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account and return token + user |
| POST | `/api/auth/login` | Sign in |
| GET/POST | `/api/categories` | List/create categories |
| GET/POST | `/api/transactions` | Paginated list/create transaction |
| PATCH/DELETE | `/api/transactions/:id` | Update/delete transaction |
| POST | `/api/import/csv` | Import CSV transactions |
| POST | `/api/receipts/parse` | OCR stub returning parsed lines |
| GET/POST | `/api/budgets` | List/create monthly budgets |
| GET | `/api/summary` | Monthly income, spend and category totals |
| GET/POST | `/api/recurring` | List/create recurring rules |

## CSV format
Required columns: `date,description,amount,type,currency`. `type` is `income` or `expense`. Example:

```csv
date,description,amount,type,currency
2026-12-01,Salary,35000,income,INR
2026-12-02,Groceries,1250,expense,INR
```

## Base currency
Each user chooses a base currency (default INR). Transactions retain their original currency and amount, plus a base-currency amount. `server/src/lib/currency.js` contains clearly labelled demo rates. Replace these with a maintained FX API and store the rate used for each transaction in production.

## Tests
```powershell
npm test --prefix server
```

## Security checklist
- Use a long, unique `JWT_SECRET`; never commit `.env`.
- Passwords are hashed with bcrypt; never store plaintext passwords.
- Validate and constrain all user input with Zod.
- Scope every data query by authenticated user ID.
- Apply rate limiting to auth and import endpoints before production.
- Use HTTPS, secure cookies or carefully managed bearer tokens, and strict CORS in production.
- Add request-size limits, CSV row/size limits, logging redaction and database backups.
- Do not treat OCR output or imported CSV text as trusted input.
- Replace demo FX rates and simulated OCR before real financial use.

## Project structure
```text
client/                 React dashboard
server/prisma/schema.prisma
server/src/             Express API, services and recurring worker
server/tests/            API tests
```
