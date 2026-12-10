import { Role, User } from '@prisma/client';

/**
 * 模块权限键。
 * - inventory / purchases / suppliers：库存采购（前端合并为一个 Stock 开关，服务端仍分别存储、分别守卫）
 * - categories / staff：经理级模块，只按角色开放，永远不可授予店员
 * - finance：可由经理授予店员
 */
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

/** 库存采购三合一：授予 Stock 时一次性写满三个字段 */
export const STOCK_PERMISSION_KEYS = [
  'inventory',
  'purchases',
  'suppliers',
] as const satisfies readonly PermissionKey[];

/** 经理级模块：只有 manager / super_admin 可用，不接受授权 */
export const MANAGER_ONLY_KEYS = [
  'categories',
  'staff',
] as const satisfies readonly PermissionKey[];

/** 可在 Staff 的 Edit access 中授予店员的模块 */
export const STAFF_GRANTABLE_KEYS = [
  'inventory',
  'finance',
] as const satisfies readonly PermissionKey[];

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

export function isSuperAdmin(role: Role | undefined | null): boolean {
  return role === Role.super_admin;
}

export function isManagerOrAbove(role: Role | undefined | null): boolean {
  return role === Role.manager || role === Role.super_admin;
}

export function isManagerOnlyKey(key: PermissionKey): boolean {
  return (MANAGER_ONLY_KEYS as readonly string[]).includes(key);
}

/** Stock 是原子开关：传入任一子项都视为整块库存采购模块 */
export function isStockKey(key: PermissionKey): boolean {
  return (STOCK_PERMISSION_KEYS as readonly string[]).includes(key);
}

export function isStaffGrantableKey(key: PermissionKey): boolean {
  return (STAFF_GRANTABLE_KEYS as readonly string[]).includes(key);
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

/**
 * 只保留可授予店员的模块：
 * Stock 是原子开关，传入任一子项都展开为 inventory / purchases / suppliers，
 * 经理级模块（categories / staff）一律剔除。
 */
export function sanitizeStaffPermissions(
  permissions: readonly PermissionKey[],
): PermissionKey[] {
  const granted = new Set<PermissionKey>();
  for (const key of permissions) {
    if (isStockKey(key)) {
      for (const stockKey of STOCK_PERMISSION_KEYS) {
        granted.add(stockKey);
      }
      continue;
    }
    if (!isStaffGrantableKey(key)) {
      continue;
    }
    granted.add(key);
  }
  return PERMISSION_KEYS.filter((key) => granted.has(key));
}

/** 账号实际拥有的模块：经理及以上恒为全量，店员读布尔字段。 */
export function permissionsFromUser(user: User): PermissionKey[] {
  if (isManagerOrAbove(user.role)) {
    return [...ALL_PERMISSION_KEYS];
  }
  const granted = PERMISSION_KEYS.filter(
    (key) => user[PERMISSION_FIELDS[key]] === true,
  );
  // 历史数据可能只勾了 purchases / suppliers，视为拥有 Stock
  if (granted.some((key) => (STOCK_PERMISSION_KEYS as readonly string[]).includes(key))) {
    for (const stockKey of STOCK_PERMISSION_KEYS) {
      if (!granted.includes(stockKey)) {
        granted.push(stockKey);
      }
    }
  }
  return PERMISSION_KEYS.filter((key) => granted.includes(key));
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

/** 当前用户是否拥有指定模块权限（经理及以上直接放行）。 */
export function hasModulePermission(
  subject: PermissionSubject | undefined,
  permission: PermissionKey,
): boolean {
  if (!subject) {
    return false;
  }
  if (isManagerOrAbove(subject.role)) {
    return true;
  }
  if (isManagerOnlyKey(permission)) {
    return false;
  }
  return subject.permissions?.includes(permission) ?? false;
}