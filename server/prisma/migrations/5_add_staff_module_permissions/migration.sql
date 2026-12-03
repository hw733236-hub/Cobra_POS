-- 员工模块权限：采购、供应商、分类、财务、员工管理分别授权。
ALTER TABLE `user`
    ADD COLUMN `can_manage_purchases` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `can_manage_suppliers` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `can_manage_categories` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `can_manage_finance` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `can_manage_staff` BOOLEAN NOT NULL DEFAULT false;
