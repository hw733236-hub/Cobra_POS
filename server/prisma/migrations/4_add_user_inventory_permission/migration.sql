-- 员工权限：允许普通店员在获得授权后执行入库、出库与盘点。
ALTER TABLE `user`
    ADD COLUMN `can_manage_inventory` BOOLEAN NOT NULL DEFAULT false;
