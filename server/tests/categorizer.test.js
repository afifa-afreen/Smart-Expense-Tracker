import { describe, it, expect } from 'vitest';
import { guessCategory } from '../src/lib/categorizer.js';
describe('keyword categorizer', () => {
  it('categorizes common food transactions', () => expect(guessCategory('Swiggy dinner','expense')).toBe('Food & Dining'));
  it('does not categorize salary as expense', () => expect(guessCategory('salary payment','expense')).toBeNull());
  it('categorizes salary as income', () => expect(guessCategory('salary payment','income')).toBe('Salary'));
});
