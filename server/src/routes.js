import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import Papa from 'papaparse';
import { z } from 'zod';
import { prisma } from './lib/prisma.js';
import { convertToBase } from './lib/currency.js';
import { guessCategory } from './lib/categorizer.js';
import { auth } from './middleware/auth.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });
const credentials = z.object({ name: z.string().min(2).max(80).optional(), email: z.string().email(), password: z.string().min(8).max(100) });
const txSchema = z.object({
  description: z.string().min(2).max(160), amount: z.coerce.number().positive().max(1e9),
  currency: z.string().length(3).default('INR'), type: z.enum(['income', 'expense']),
  date: z.coerce.date(), categoryId: z.string().optional().nullable(), source: z.string().optional()
});
function tokenFor(user) { return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '2h' }); }
function safeUser(user) { return { id: user.id, name: user.name, email: user.email, baseCurrency: user.baseCurrency }; }

router.post('/auth/register', async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, email, password } = parsed.data;
  try {
    const user = await prisma.user.create({ data: { name: name || 'New User', email: email.toLowerCase(), passwordHash: await bcrypt.hash(password, 12) } });
    res.status(201).json({ token: tokenFor(user), user: safeUser(user) });
  } catch (e) { res.status(409).json({ error: 'Email already registered' }); }
});
router.post('/auth/login', async (req, res) => {
  const parsed = credentials.pick({ email: true, password: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Valid email and password required' });
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ error: 'Invalid email or password' });
  res.json({ token: tokenFor(user), user: safeUser(user) });
});

router.use(auth);
router.get('/me', async (req, res) => res.json(safeUser(await prisma.user.findUnique({ where: { id: req.userId } }))));

router.get('/categories', async (req, res) => res.json(await prisma.category.findMany({ where: { userId: req.userId }, orderBy: { name: 'asc' } })));
router.post('/categories', async (req, res) => {
  const s = z.object({ name: z.string().min(2).max(60), color: z.string().optional(), kind: z.enum(['income','expense']).default('expense') }).safeParse(req.body);
  if (!s.success) return res.status(400).json({ error: s.error.flatten() });
  try { res.status(201).json(await prisma.category.create({ data: { ...s.data, userId: req.userId } })); }
  catch { res.status(409).json({ error: 'Category already exists' }); }
});

router.get('/transactions', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
  const where = { userId: req.userId };
  if (['income','expense'].includes(req.query.type)) where.type = req.query.type;
  const [items, total] = await Promise.all([
    prisma.transaction.findMany({ where, include: { category: true }, orderBy: { date: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.transaction.count({ where })
  ]);
  res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
});
router.post('/transactions', async (req, res) => {
  const s = txSchema.safeParse(req.body);
  if (!s.success) return res.status(400).json({ error: s.error.flatten() });
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    let categoryId = s.data.categoryId;
    if (categoryId) {
      const owned = await prisma.category.findFirst({ where: { id: categoryId, userId: req.userId } });
      if (!owned) return res.status(400).json({ error: 'Invalid category' });
    } else {
      const guess = guessCategory(s.data.description, s.data.type);
      if (guess) categoryId = (await prisma.category.findFirst({ where: { userId: req.userId, name: guess, kind: s.data.type } }))?.id;
    }
    const converted = convertToBase(s.data.amount, s.data.currency, user.baseCurrency);
    const tx = await prisma.transaction.create({ data: { ...s.data, userId: req.userId, categoryId, baseCurrency: user.baseCurrency, baseAmount: converted.baseAmount, fxRate: converted.fxRate }, include: { category: true } });
    res.status(201).json(tx);
  } catch (e) { res.status(400).json({ error: e.message }); }
});
router.patch('/transactions/:id', async (req, res) => {
  const s = txSchema.partial().safeParse(req.body);
  if (!s.success) return res.status(400).json({ error: s.error.flatten() });
  const existing = await prisma.transaction.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!existing) return res.status(404).json({ error: 'Transaction not found' });
  const data = { ...s.data };
  if (data.categoryId) {
    const c = await prisma.category.findFirst({ where: { id: data.categoryId, userId: req.userId } });
    if (!c) return res.status(400).json({ error: 'Invalid category' });
  }
  if (data.amount || data.currency) {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    const converted = convertToBase(data.amount ?? Number(existing.amount), data.currency ?? existing.currency, user.baseCurrency);
    data.baseAmount = converted.baseAmount; data.fxRate = converted.fxRate; data.baseCurrency = user.baseCurrency;
  }
  res.json(await prisma.transaction.update({ where: { id: existing.id }, data, include: { category: true } }));
});
router.delete('/transactions/:id', async (req, res) => {
  const found = await prisma.transaction.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!found) return res.status(404).json({ error: 'Transaction not found' });
  await prisma.transaction.delete({ where: { id: found.id } }); res.status(204).end();
});

router.post('/import/csv', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Upload a CSV file using field name file' });
  const parsed = Papa.parse(req.file.buffer.toString('utf8'), { header: true, skipEmptyLines: true });
  if (parsed.errors.length) return res.status(400).json({ error: 'CSV could not be parsed', details: parsed.errors.slice(0, 5) });
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  const rows = [], errors = [];
  for (const [i, row] of parsed.data.entries()) {
    const s = txSchema.safeParse({ ...row, source: 'csv' });
    if (!s.success) { errors.push({ row: i + 2, error: 'Invalid row' }); continue; }
    try {
      const fx = convertToBase(s.data.amount, s.data.currency, user.baseCurrency);
      const guessed = guessCategory(s.data.description, s.data.type);
      const category = guessed ? await prisma.category.findFirst({ where: { userId: req.userId, name: guessed, kind: s.data.type } }) : null;
      rows.push({ ...s.data, userId: req.userId, categoryId: category?.id, baseCurrency: user.baseCurrency, baseAmount: fx.baseAmount, fxRate: fx.fxRate });
    } catch { errors.push({ row: i + 2, error: 'Unsupported currency' }); }
  }
  if (rows.length) await prisma.transaction.createMany({ data: rows });
  res.status(201).json({ imported: rows.length, rejected: errors.length, errors });
});
router.post('/receipts/parse', upload.single('receipt'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Upload an image using field name receipt' });
  res.json({ mode: 'stub', message: 'OCR integration placeholder. No image recognition was performed.', merchant: 'Sample Store', date: new Date().toISOString().slice(0,10), currency: 'INR', lines: [{ description: 'Sample item', quantity: 1, amount: 120 }], total: 120 });
});

router.get('/budgets', async (req, res) => res.json(await prisma.budget.findMany({ where: { userId: req.userId }, orderBy: { month: 'desc' } })));
router.post('/budgets', async (req, res) => {
  const s = z.object({ categoryId: z.string().optional().nullable(), month: z.string().regex(/^\\d{4}-\\d{2}$/), limitAmount: z.coerce.number().positive(), currency: z.string().length(3).default('INR') }).safeParse(req.body);
  if (!s.success) return res.status(400).json({ error: s.error.flatten() });
  try { res.status(201).json(await prisma.budget.upsert({ where: { userId_categoryId_month: { userId: req.userId, categoryId: s.data.categoryId || null, month: s.data.month } }, create: { ...s.data, userId: req.userId }, update: { limitAmount: s.data.limitAmount, currency: s.data.currency } })); }
  catch { res.status(400).json({ error: 'Could not save budget' }); }
});
router.get('/summary', async (req, res) => {
  const month = /^\\d{4}-\\d{2}$/.test(req.query.month) ? req.query.month : new Date().toISOString().slice(0,7);
  const start = new Date(`${month}-01T00:00:00.000Z`), end = new Date(start); end.setUTCMonth(end.getUTCMonth()+1);
  const rows = await prisma.transaction.findMany({ where: { userId: req.userId, date: { gte: start, lt: end } }, include: { category: true } });
  const income = rows.filter(x => x.type === 'income').reduce((a,x) => a + Number(x.baseAmount), 0);
  const expenses = rows.filter(x => x.type === 'expense').reduce((a,x) => a + Number(x.baseAmount), 0);
  const byCategory = {};
  rows.filter(x => x.type === 'expense').forEach(x => { const k = x.category?.name || 'Uncategorized'; byCategory[k] = (byCategory[k] || 0) + Number(x.baseAmount); });
  res.json({ month, currency: rows[0]?.baseCurrency || 'INR', income, expenses, balance: income-expenses, byCategory: Object.entries(byCategory).map(([name,value]) => ({ name, value })) });
});
router.get('/recurring', async (req,res) => res.json(await prisma.recurringRule.findMany({ where: { userId: req.userId }, orderBy: { nextRun: 'asc' } })));
router.post('/recurring', async (req,res) => {
  const s = z.object({ description: z.string().min(2), amount: z.coerce.number().positive(), currency: z.string().length(3).default('INR'), type: z.enum(['income','expense']).default('expense'), frequency: z.enum(['daily','weekly','monthly']).default('monthly'), nextRun: z.coerce.date() }).safeParse(req.body);
  if (!s.success) return res.status(400).json({ error: s.error.flatten() });
  res.status(201).json(await prisma.recurringRule.create({ data: { ...s.data, userId: req.userId } }));
});
export default router;
