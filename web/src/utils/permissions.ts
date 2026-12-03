export const PERMISSION_KEYS = [
  'inventory',
  'purchases',
  'suppliers',
  'categories',
  'finance',
  'staff',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export interface PermissionOption {
  key: PermissionKey;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
}

export const PERMISSION_OPTIONS: PermissionOption[] = [
  {
    key: 'inventory',
    label: 'Inventory',
    shortLabel: 'Inventory',
    description: 'Stock in, stock out, stock count and stock logs',
    icon: 'inventory_2',
  },
  {
    key: 'purchases',
    label: 'Purchases',
    shortLabel: 'Purchases',
    description: 'Create, receive and cancel purchase orders',
    icon: 'shopping_cart',
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    shortLabel: 'Suppliers',
    description: 'Add and edit supplier accounts',
    icon: 'local_shipping',
  },
  {
    key: 'categories',
    label: 'Categories',
    shortLabel: 'Categories',
    description: 'Add, rename, reorder and disable product categories',
    icon: 'category',
  },
  {
    key: 'finance',
    label: 'Finance',
    shortLabel: 'Finance',
    description: 'Income, balance sheet, cash flow and expenses',
    icon: 'monitoring',
  },
  {
    key: 'staff',
    label: 'Staff management',
    shortLabel: 'Staff',
    description: 'Create staff, assign access and reset passwords',
    icon: 'group',
  },
];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  inventory: 'Inventory',
  purchases: 'Purchases',
  suppliers: 'Suppliers',
  categories: 'Categories',
  finance: 'Finance',
  staff: 'Staff management',
};

export const PERMISSION_SHORT_LABELS: Record<PermissionKey, string> = {
  inventory: 'Inventory',
  purchases: 'Purchases',
  suppliers: 'Suppliers',
  categories: 'Categories',
  finance: 'Finance',
  staff: 'Staff',
};

interface PermissionProfile {
  role: 'manager' | 'staff';
  permissions?: PermissionKey[];
  canManageInventory?: boolean;
}

/** 店长天然拥有全部权限；兼容旧账号的 canManageInventory 字段。 */
export function hasPermission(
  profile: PermissionProfile | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!profile) {
    return false;
  }
  if (profile.role === 'manager') {
    return true;
  }
  if (profile.permissions?.includes(permission)) {
    return true;
  }
  return permission === 'inventory' && profile.canManageInventory === true;
}

/** 返回店员当前拥有的权限（店长返回全部）。 */
export function permissionsOf(
  profile: PermissionProfile | null | undefined,
): PermissionKey[] {
  if (!profile) {
    return [];
  }
  if (profile.role === 'manager') {
    return [...PERMISSION_KEYS];
  }
  return PERMISSION_KEYS.filter((key) => hasPermission(profile, key));
}
