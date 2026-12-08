import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const passwordHash = await bcrypt.hash('DemoPass123!', 10);
  const user = await prisma.user.upsert({
    where: { email: 'demo@example.com' },
    update: {},
    create: { name: 'Demo User', email: 'demo@example.com', passwordHash, baseCurrency: 'INR' }
  });
  const defaults = [
    ['Food & Dining', '#f59e0b'], ['Transport', '#38bdf8'],
    ['Shopping', '#c084fc'], ['Housing', '#34d399'],
    ['Salary', '#22c55e']
  ];
  for (const [name, color] of defaults) {
    await prisma.category.upsert({
      where: { userId_name_kind: { userId: user.id, name, kind: name === 'Salary' ? 'income' : 'expense' } },
      update: {}, create: { userId: user.id, name, color, kind: name === 'Salary' ? 'income' : 'expense' }
    });
  }
  const count = await prisma.transaction.count({ where: { userId: user.id } });
  if (!count) {
    const cats = await prisma.category.findMany({ where: { userId: user.id } });
    const food = cats.find(c => c.name === 'Food & Dining');
    const salary = cats.find(c => c.name === 'Salary');
    await prisma.transaction.createMany({ data: [
      { userId: user.id, description: 'Monthly salary', amount: 52000, currency: 'INR', baseAmount: 52000, baseCurrency: 'INR', fxRate: 1, type: 'income', date: new Date(), categoryId: salary.id, source: 'demo' },
      { userId: user.id, description: 'Groceries and essentials', amount: 2450, currency: 'INR', baseAmount: 2450, baseCurrency: 'INR', fxRate: 1, type: 'expense', date: new Date(), categoryId: food.id, source: 'demo' }
    ]});
  }
}
main().then(() => prisma.$disconnect()).catch(e => { console.error(e); process.exit(1); });
