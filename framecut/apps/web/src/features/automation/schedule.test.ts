import { expect, test } from 'vitest';
import { defaultSchedule, isUsable, slotAt } from './schedule';

test('cada publicación sale a la misma hora, también al pasar de mes', () => {
  const schedule = { first: '2027-03-26T18:00', every: '2' } as const;
  const dates = [0, 1, 2, 3].map((index) => slotAt(schedule, index));
  expect(dates.map((date) => date.getHours())).toEqual([18, 18, 18, 18]);
  expect(dates.map((date) => date.getDate())).toEqual([26, 28, 30, 1]);
});

test('propone mañana por la tarde y no admite horas que ya han pasado', () => {
  const now = new Date(2026, 11, 31, 23, 0);
  const schedule = defaultSchedule(now);
  expect(schedule.first).toBe('2027-01-01T18:00');
  expect(isUsable(schedule, now)).toBe(true);
  expect(isUsable({ first: '2026-12-31T22:00', every: '1' }, now)).toBe(false);
  expect(isUsable({ first: '', every: '1' }, now)).toBe(false);
});
