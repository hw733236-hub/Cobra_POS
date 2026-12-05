-- 盘点差异单（PRD 4.15）：一次盘点一张单据 + 明细，供确认后追溯与导出。
CREATE TABLE `stock_check` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `check_no` VARCHAR(32) NOT NULL,
  `note` VARCHAR(255) NULL,
  `operator_id` INT NOT NULL,
  `item_count` INT NOT NULL,
  `diff_count` INT NOT NULL,
  `variance_fen` INT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `stock_check_check_no_key`(`check_no`),
  INDEX `stock_check_created_at_idx`(`created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `stock_check_item` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `check_id` INT NOT NULL,
  `product_id` INT NOT NULL,
  `product_name` VARCHAR(80) NOT NULL,
  `system_qty` INT NOT NULL,
  `counted_qty` INT NOT NULL,
  `diff_qty` INT NOT NULL,
  `cost_fen` INT NOT NULL,
  `variance_fen` INT NOT NULL,
  INDEX `stock_check_item_check_id_idx`(`check_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `stock_check`
  ADD CONSTRAINT `stock_check_operator_id_fkey`
  FOREIGN KEY (`operator_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `stock_check_item`
  ADD CONSTRAINT `stock_check_item_check_id_fkey`
  FOREIGN KEY (`check_id`) REFERENCES `stock_check`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;