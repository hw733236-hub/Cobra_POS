-- 角色枚举新增 super_admin（最高权限，全系统唯一）
ALTER TABLE `user` MODIFY `role` ENUM('super_admin', 'manager', 'staff') NOT NULL DEFAULT 'staff';

-- 唯一槽位：仅超级管理员写入 'primary'，唯一索引保证全库只有一位
ALTER TABLE `user` ADD COLUMN `super_admin_slot` VARCHAR(16) NULL;
CREATE UNIQUE INDEX `user_super_admin_slot_key` ON `user`(`super_admin_slot`);

-- 店主账号升级为超级管理员，账号名改为 Super Admin
UPDATE `user`
SET `role` = 'super_admin',
    `name` = 'Super Admin',
    `super_admin_slot` = 'primary'
WHERE `account` = '10000001';