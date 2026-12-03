import { describe, expect, it } from 'vitest';

import {
  hasPermission,
  permissionsOf,
  type PermissionKey,
} from '../permissions';

describe('permission helpers', () => {
  it('grants every module to managers', () => {
    const profile = {
      role: 'manager' as const,
      permissions: [] as PermissionKey[],
    };
    for (const permission of permissionsOf(profile)) {
      expect(hasPermission(profile, permission)).toBe(true);
    }
    expect(permissionsOf(profile)).toHaveLength(6);
  });

  it('only grants the selected modules to staff', () => {
    const profile = {
      role: 'staff' as const,
      permissions: ['purchases', 'finance'] as PermissionKey[],
    };
    expect(hasPermission(profile, 'purchases')).toBe(true);
    expect(hasPermission(profile, 'finance')).toBe(true);
    expect(hasPermission(profile, 'inventory')).toBe(false);
    expect(hasPermission(profile, 'staff')).toBe(false);
  });

  it('keeps legacy inventory permission for existing sessions', () => {
    const profile = {
      role: 'staff' as const,
      canManageInventory: true,
    };
    expect(hasPermission(profile, 'inventory')).toBe(true);
    expect(hasPermission(profile, 'suppliers')).toBe(false);
    expect(permissionsOf(profile)).toEqual(['inventory']);
  });

  it('returns no access for a missing profile', () => {
    expect(hasPermission(null, 'inventory')).toBe(false);
    expect(permissionsOf(undefined)).toEqual([]);
  });
});
