export type UserRole = 'super_admin' | 'manager' | 'staff';

/**
 * 模块键：inventory / purchases / suppliers 在界面上合并为一个 Stock 开关，
 * 服务端仍分别存储与守卫；categories / staff 为经理级模块，不可授予店员。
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

/** Stock 三合一对应的服务端字段 */
export const STOCK_PERMISSION_KEYS = [
  'inventory',
  'purchases',
  'suppliers',
] as const satisfies readonly PermissionKey[];

/** 经理级模块：只按角色开放，永远不出现在授权勾选里 */
export const MANAGER_ONLY_KEYS = [
  'categories',
  'staff',
] as const satisfies readonly PermissionKey[];

export interface PermissionOption {
  key: PermissionKey;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
}

/** Staff 的 Edit access 中可勾选的模块（Stock 写入三个库存采购字段） */
export const PERMISSION_OPTIONS: PermissionOption[] = [
  {
    key: 'inventory',
    label: 'Stock',
    shortLabel: 'Stock',
    description: 'Inventory, purchases and suppliers',
    icon: 'inventory_2',
  },
  {
    key: 'finance',
    label: 'Finance',
    shortLabel: 'Finance',
    description: 'Income, balance sheet, cash flow and expenses',
    icon: 'monitoring',
  },
];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  inventory: 'Stock',
  purchases: 'Stock',
  suppliers: 'Stock',
  categories: 'Categories',
  finance: 'Finance',
  staff: 'Staff management',
};

export const PERMISSION_SHORT_LABELS: Record<PermissionKey, string> = {
  inventory: 'Stock',
  purchases: 'Stock',
  suppliers: 'Stock',
  categories: 'Categories',
  finance: 'Finance',
  staff: 'Staff',
};

export function isSuperAdmin(role: UserRole | null | undefined): boolean {
  return role === 'super_admin';
}

export function isManagerOrAbove(role: UserRole | null | undefined): boolean {
  return role === 'manager' || role === 'super_admin';
}

export function roleLabel(role: UserRole | null | undefined): string {
  if (role === 'super_admin') {
    return 'Super Admin';
  }
  return role === 'manager' ? 'Manager' : 'Staff';
}

interface PermissionProfile {
  role: UserRole;
  permissions?: PermissionKey[];
  canManageInventory?: boolean;
}

/** 经理及以上天然拥有全部权限；店员按勾选的模块判断。 */
export function hasPermission(
  profile: PermissionProfile | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!profile) {
    return false;
  }
  if (isManagerOrAbove(profile.role)) {
    return true;
  }
  if ((MANAGER_ONLY_KEYS as readonly string[]).includes(permission)) {
    return false;
  }
  if (profile.permissions?.includes(permission)) {
    return true;
  }
  if (permission === 'inventory' && profile.canManageInventory === true) {
    return true;
  }
  // 历史数据里只勾了 purchases / suppliers 的账号同样视为拥有 Stock
  return (
    permission === 'inventory' &&
    !!profile.permissions?.some((key) =>
      (STOCK_PERMISSION_KEYS as readonly string[]).includes(key),
    )
  );
}

/** 返回账号当前拥有的权限（经理及以上返回全部）。 */
export function permissionsOf(
  profile: PermissionProfile | null | undefined,
): PermissionKey[] {
  if (!profile) {
    return [];
  }
  if (isManagerOrAbove(profile.role)) {
    return [...PERMISSION_KEYS];
  }
  return PERMISSION_KEYS.filter((key) => hasPermission(profile, key));
}

/** 把勾选结果转成提交给服务端的权限数组（Stock 展开为三个字段） */
export function permissionsForSubmit(
  selected: readonly PermissionKey[],
): PermissionKey[] {
  const granted = new Set<PermissionKey>();
  for (const key of selected) {
    if (key === 'inventory') {
      for (const stockKey of STOCK_PERMISSION_KEYS) {
        granted.add(stockKey);
      }
      continue;
    }
    granted.add(key);
  }
  return PERMISSION_KEYS.filter((key) => granted.has(key));
}