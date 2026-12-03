-- 单设备登录：记录账号当前持有的活动会话与设备标识（P2-3）。
ALTER TABLE `user`
    ADD COLUMN `active_session_id` VARCHAR(64) NULL,
    ADD COLUMN `active_device_id` VARCHAR(64) NULL,
    ADD COLUMN `active_device_name` VARCHAR(120) NULL,
    ADD COLUMN `active_session_at` DATETIME(3) NULL;
