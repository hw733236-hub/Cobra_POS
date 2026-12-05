import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';

import { useAuthStore } from '@/stores/auth';
import type { PermissionKey } from '@/utils/permissions';

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/SignInView.vue'),
    meta: { title: 'Sign In', public: true },
  },
  {
    path: '/change-password',
    name: 'change-password',
    component: () => import('@/views/ChangePasswordView.vue'),
    meta: { title: 'Change Password' },
  },
  {
    path: '/pos',
    name: 'pos',
    component: () => import('@/views/RegisterView.vue'),
    meta: { title: 'POS' },
  },
  {
    // 旧地址保留跳转，书签与已安装快捷方式不失效
    path: '/register',
    redirect: '/pos',
  },
  {
    path: '/checkout',
    name: 'checkout',
    component: () => import('@/views/CheckoutView.vue'),
    meta: { title: 'Checkout' },
  },
  {
    path: '/orders',
    name: 'orders',
    component: () => import('@/views/OrdersView.vue'),
    meta: { title: 'Orders' },
  },
  {
    path: '/orders/:id',
    name: 'order-detail',
    component: () => import('@/views/OrderDetailView.vue'),
    meta: { title: 'Order Detail' },
  },
  {
    path: '/products',
    name: 'products',
    component: () => import('@/views/ProductsView.vue'),
    meta: { title: 'Products' },
  },
  {
    path: '/products/new',
    name: 'product-new',
    component: () => import('@/views/ProductEditView.vue'),
    meta: { title: 'New Product' },
  },
  {
    path: '/products/:id',
    name: 'product-detail',
    component: () => import('@/views/ProductDetailView.vue'),
    meta: { title: 'Product Detail' },
  },
  {
    path: '/products/:id/edit',
    name: 'product-edit',
    component: () => import('@/views/ProductEditView.vue'),
    meta: { title: 'Edit Product' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/SettingsView.vue'),
    meta: { title: 'Settings' },
  },
  {
    path: '/settings/categories',
    name: 'settings-categories',
    component: () => import('@/views/CategoriesView.vue'),
    meta: { title: 'Categories', permission: 'categories', role: 'manager' },
  },
  {
    path: '/settings/store',
    name: 'settings-store',
    component: () => import('@/views/StoreInfoView.vue'),
    meta: { title: 'Store Information' },
  },
  {
    path: '/settings/payment-accounts',
    name: 'settings-payment-accounts',
    component: () => import('@/views/PaymentAccountsView.vue'),
    meta: { title: 'Payment Accounts', role: 'super_admin' },
  },
  {
    path: '/settings/refund-policy',
    name: 'settings-refund-policy',
    component: () => import('@/views/RefundPolicyView.vue'),
    meta: { title: 'Refund Policy', role: 'manager' },
  },
  {
    path: '/settings/printer',
    name: 'settings-printer',
    component: () => import('@/views/PrinterView.vue'),
    meta: { title: 'Printer' },
  },
  {
    path: '/settings/shift-close',
    name: 'settings-shift-close',
    component: () => import('@/views/ShiftCloseView.vue'),
    meta: { title: 'Shift Close' },
  },
  {
    path: '/settings/offline-orders',
    name: 'settings-offline-orders',
    component: () => import('@/views/OfflineOrdersView.vue'),
    meta: { title: 'Offline Orders' },
  },
  {
    path: '/settings/backup',
    name: 'settings-backup',
    component: () => import('@/views/BackupView.vue'),
    meta: { title: 'Database Backup', role: 'manager' },
  },
  {
    path: '/inventory',
    name: 'inventory',
    component: () => import('@/views/InventoryView.vue'),
    meta: { title: 'Inventory', permission: 'inventory' },
  },
  {
    path: '/purchases',
    name: 'purchases',
    component: () => import('@/views/PurchasesView.vue'),
    meta: { title: 'Purchases', permission: 'purchases' },
  },
  {
    path: '/suppliers',
    name: 'suppliers',
    component: () => import('@/views/SuppliersView.vue'),
    meta: { title: 'Suppliers', permission: 'suppliers' },
  },
  {
    path: '/finance',
    name: 'finance',
    component: () => import('@/views/FinanceView.vue'),
    meta: { title: 'Finance', permission: 'finance' },
  },
  {
    path: '/staff',
    name: 'staff',
    component: () => import('@/views/StaffView.vue'),
    meta: { title: 'Staff', permission: 'staff', role: 'manager' },
  },
  {
    path: '/',
    redirect: '/pos',
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/pos',
  },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
});

router.beforeEach((to) => {
  const auth = useAuthStore();
  const isPublic = to.meta.public === true;

  if (!auth.isAuthenticated && !isPublic) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }
  if (auth.isAuthenticated && auth.mustChangePassword && to.name !== 'change-password') {
    return { name: 'change-password' };
  }
  if (auth.isAuthenticated && to.name === 'login') {
    return { name: 'pos' };
  }
  const requiredRole = to.meta.role;
  if (auth.isAuthenticated && typeof requiredRole === 'string') {
    const allowed =
      requiredRole === 'super_admin' ? auth.isSuperAdmin : auth.isManagerOrAbove;
    if (!allowed) {
      return { name: 'settings' };
    }
  }

  const permission = to.meta.permission;
  if (
    auth.isAuthenticated &&
    typeof permission === 'string' &&
    !auth.can(permission as PermissionKey)
  ) {
    return { name: 'settings' };
  }
  return true;
});

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : 'Cobra POS';
  document.title = `${title} - Cobra POS`;
});

export default router;


