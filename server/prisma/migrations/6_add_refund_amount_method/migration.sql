-- Add refund amount and refund route (cash / bank transfer).
ALTER TABLE `order`
  ADD COLUMN `refunded_fen` INT NOT NULL DEFAULT 0,
  ADD COLUMN `refund_method` ENUM('cash', 'bank') NULL;

-- Historical refunds were always full refunds through the cash drawer.
UPDATE `order`
SET `refunded_fen` = `payable_fen`,
    `refund_method` = 'cash'
WHERE `status` = 'refunded';
