import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import router from './routes.js';
import { startRecurringWorker } from './worker.js';

if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) throw new Error('DATABASE_URL and JWT_SECRET are required');
const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.get('/health', (_req,res) => res.json({ status: 'ok', service: 'smart-expense-tracker-api' }));
app.use('/api/auth', rateLimit({ windowMs: 15*60*1000, limit: 30 }));
app.use('/api', router);
app.use((err, _req, res, _next) => { console.error(err.message); res.status(500).json({ error: 'Internal server error' }); });
if (process.env.NODE_ENV !== 'test') {
  startRecurringWorker();
  app.listen(process.env.PORT || 4000, () => console.log(`API running on http://localhost:${process.env.PORT || 4000}`));
}
export default app;
