import { describe, expect, it } from 'vitest';

import { matchesStaffQuery } from '../staff';

describe('matchesStaffQuery', () => {
  it('returns all rows for an empty query', () => {
    expect(matchesStaffQuery('Aung Ko', '90009999', '')).toBe(true);
    expect(matchesStaffQuery('Aung Ko', '90009999', '   ')).toBe(true);
  });

  it('matches names without case sensitivity', () => {
    expect(matchesStaffQuery('Aung Ko', '90009999', 'aung')).toBe(true);
    expect(matchesStaffQuery('Aung Ko', '90009999', 'KO')).toBe(true);
  });

  it('matches partial staff IDs', () => {
    expect(matchesStaffQuery('Aung Ko', '90009999', '0999')).toBe(true);
    expect(matchesStaffQuery('Aung Ko', '90009999', ' 9000 ')).toBe(true);
  });

  it('rejects names and IDs that do not match', () => {
    expect(matchesStaffQuery('Aung Ko', '90009999', 'manager')).toBe(false);
    expect(matchesStaffQuery('Aung Ko', '90009999', '1234')).toBe(false);
  });
});
