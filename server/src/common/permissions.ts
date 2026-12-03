import { Role, User } from '@prisma/client';

/** 可授予店员的模块权限；店长始终拥有全部权限。 */
export const PERMISSION_KEYS = [
  'inventory',
  'purchases',
  'suppliers',
  'categories',
  'finance',
  'staff',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_KEYS;

const PERMISSION_FIELDS: Record<PermissionKey, keyof User> = {
  inventory: 'canManageInventory',
  purchases: 'canManagePurchases',
  suppliers: 'canManageSuppliers',
  categories: 'canManageCategories',
  finance: 'canManageFinance',
  staff: 'canManageStaff',
};

export function isPermissionKey(value: string): value is PermissionKey {
  return (PERMISSION_KEYS as readonly string[]).includes(value);
}

/** 规范化前端传入的权限数组：去重、过滤未知项。 */
export function normalizePermissions(
  permissions: readonly string[] | undefined,
): PermissionKey[] {
  if (!permissions) {
    return [];
  }
  return Array.from(new Set(permissions.filter(isPermissionKey)));
}

export function permissionsFromUser(user: User): PermissionKey[] {
  if (user.role === Role.manager) {
    return [...ALL_PERMISSION_KEYS];
  }
  return PERMISSION_KEYS.filter((key) => user[PERMISSION_FIELDS[key]] === true);
}

export function permissionData(
  permissions: Iterable<PermissionKey>,
): Record<string, boolean> {
  const granted = new Set(permissions);
  return {
    canManageInventory: granted.has('inventory'),
    canManagePurchases: granted.has('purchases'),
    canManageSuppliers: granted.has('suppliers'),
    canManageCategories: granted.has('categories'),
    canManageFinance: granted.has('finance'),
    canManageStaff: granted.has('staff'),
  };
}

export interface PermissionSubject {
  role: Role;
  permissions?: readonly PermissionKey[];
}

/** 当前用户是否拥有指定模块权限（店长直接放行）。 */
export function hasModulePermission(
  subject: PermissionSubject | undefined,
  permission: PermissionKey,
): boolean {
  if (!subject) {
    return false;
  }
  if (subject.role === Role.manager) {
    return true;
  }
  return subject.permissions?.includes(permission) ?? false;
}
