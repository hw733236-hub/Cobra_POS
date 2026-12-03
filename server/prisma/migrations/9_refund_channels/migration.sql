-- Refund channels now mirror the checkout payment channels.
-- `bank` stays in the enum only so historical refund records remain valid.
ALTER TABLE `order`
  MODIFY COLUMN `refund_method` ENUM('cash', 'kpay', 'wave', 'trusty', 'bank') NULL;

ALTER TABLE `order_refund`
  MODIFY COLUMN `method` ENUM('cash', 'kpay', 'wave', 'trusty', 'bank') NOT NULL;
