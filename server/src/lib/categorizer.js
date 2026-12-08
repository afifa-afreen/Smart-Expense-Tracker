const rules = [
  { terms: ['uber', 'ola', 'fuel', 'petrol', 'bus', 'train', 'metro'], category: 'Transport' },
  { terms: ['grocery', 'supermarket', 'restaurant', 'food', 'cafe', 'swiggy', 'zomato'], category: 'Food & Dining' },
  { terms: ['amazon', 'shopping', 'clothes', 'flipkart'], category: 'Shopping' },
  { terms: ['rent', 'electricity', 'water', 'internet'], category: 'Housing' },
  { terms: ['salary', 'payroll', 'wage'], category: 'Salary' }
];
export function guessCategory(description, type) {
  const text = String(description || '').toLowerCase();
  const match = rules.find(r => r.terms.some(term => text.includes(term)));
  if (!match || (type === 'income') !== (match.category === 'Salary')) return null;
  return match.category;
}
