import cron from 'node-cron';
import { prisma } from './lib/prisma.js';
import { convertToBase } from './lib/currency.js';
import { guessCategory } from './lib/categorizer.js';

export function startRecurringWorker() {
  cron.schedule('5 0 * * *', async () => {
    const now = new Date();
    const due = await prisma.recurringRule.findMany({ where: { active: true, nextRun: { lte: now } } });
    for (const rule of due) {
      try {
        const user = await prisma.user.findUnique({ where: { id: rule.userId } });
        const fx = convertToBase(Number(rule.amount), rule.currency, user.baseCurrency);
        const guessed = guessCategory(rule.description, rule.type);
        const category = guessed ? await prisma.category.findFirst({ where: { userId: user.id, name: guessed, kind: rule.type } }) : null;
        await prisma.$transaction([
          prisma.transaction.create({ data: { userId: user.id, description: rule.description, amount: rule.amount, currency: rule.currency, baseAmount: fx.baseAmount, baseCurrency: user.baseCurrency, fxRate: fx.fxRate, type: rule.type, date: rule.nextRun, source: 'recurring', categoryId: category?.id } }),
          prisma.recurringRule.update({ where: { id: rule.id }, data: { nextRun: nextDate(rule.nextRun, rule.frequency) } })
        ]);
      } catch (error) { console.error('Recurring rule failed:', rule.id, error.message); }
    }
  });
}
function nextDate(date, frequency) {
  const d = new Date(date);
  if (frequency === 'daily') d.setDate(d.getDate()+1);
  else if (frequency === 'weekly') d.setDate(d.getDate()+7);
  else d.setMonth(d.getMonth()+1);
  return d;
}
