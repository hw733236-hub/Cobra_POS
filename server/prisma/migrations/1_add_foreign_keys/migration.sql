-- 补齐初始建表时缺失的外键约束。
-- 背景：0_init 首次执行时表为 MyISAM，MySQL 静默跳过 ADD CONSTRAINT，
-- 后经 1_innodb_engine 将表转为 InnoDB，但外键未补回。
-- 写法幂等：约束已存在（如全新库由 0_init 直接建出外键）时跳过，避免重复添加报错。

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'shift_user_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `shift` ADD CONSTRAINT `shift_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'product_category_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `product` ADD CONSTRAINT `product_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'purchase_order_supplier_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `purchase_order` ADD CONSTRAINT `purchase_order_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `supplier`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'purchase_order_created_by_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `purchase_order` ADD CONSTRAINT `purchase_order_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'purchase_item_purchase_order_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `purchase_item` ADD CONSTRAINT `purchase_item_purchase_order_id_fkey` FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'purchase_item_product_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `purchase_item` ADD CONSTRAINT `purchase_item_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'stock_log_product_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `stock_log` ADD CONSTRAINT `stock_log_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'stock_log_operator_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `stock_log` ADD CONSTRAINT `stock_log_operator_id_fkey` FOREIGN KEY (`operator_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'order_user_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `order` ADD CONSTRAINT `order_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'order_shift_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `order` ADD CONSTRAINT `order_shift_id_fkey` FOREIGN KEY (`shift_id`) REFERENCES `shift`(`id`) ON DELETE SET NULL ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'order_item_order_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `order_item` ADD CONSTRAINT `order_item_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;

SET @fk_exists := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'order_item_product_id_fkey');
SET @fk_ddl := IF(@fk_exists = 0, 'ALTER TABLE `order_item` ADD CONSTRAINT `order_item_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'DO 0');
PREPARE fk_stmt FROM @fk_ddl;
EXECUTE fk_stmt;
DEALLOCATE PREPARE fk_stmt;
