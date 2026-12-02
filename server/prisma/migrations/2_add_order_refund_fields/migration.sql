-- 订单退款审计字段与退款回补库存流水类型（P1-5）。
ALTER TABLE `order`
    ADD COLUMN `refunded_at` DATETIME(3) NULL,
    ADD COLUMN `refund_reason` VARCHAR(255) NULL,
    ADD COLUMN `refunded_by` INTEGER NULL,
    ADD COLUMN `restocked` BOOLEAN NULL;

ALTER TABLE `stock_log`
    MODIFY COLUMN `type` ENUM('purchase_in', 'manual_in', 'manual_out', 'sale_out', 'check', 'refund_in') NOT NULL;

CREATE INDEX `order_refunded_by_idx` ON `order`(`refunded_by`);

ALTER TABLE `order`
    ADD CONSTRAINT `order_refunded_by_fkey`
    FOREIGN KEY (`refunded_by`) REFERENCES `user`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
