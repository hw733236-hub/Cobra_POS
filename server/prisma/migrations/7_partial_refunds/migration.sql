-- Support multiple partial refunds per order.
ALTER TABLE `order`
  MODIFY COLUMN `status` ENUM('completed', 'partially_refunded', 'refunded')
  NOT NULL DEFAULT 'completed';

CREATE TABLE `order_refund` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `order_id`    INT          NOT NULL,
  `amount_fen`  INT          NOT NULL,
  `method`      ENUM('cash', 'bank') NOT NULL,
  `reason`      VARCHAR(255) NOT NULL,
  `restocked`   BOOLEAN      NOT NULL DEFAULT false,
  `refunded_by` INT          NOT NULL,
  `created_at`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `order_refund_order_id_idx` (`order_id`),
  KEY `order_refund_refunded_by_idx` (`refunded_by`),
  KEY `order_refund_created_at_idx` (`created_at`),
  CONSTRAINT `order_refund_order_fkey` FOREIGN KEY (`order_id`)
    REFERENCES `order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `order_refund_refunded_by_fkey` FOREIGN KEY (`refunded_by`)
    REFERENCES `user` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Historical refunds were single full refunds.
INSERT INTO `order_refund`
  (`order_id`, `amount_fen`, `method`, `reason`, `restocked`, `refunded_by`, `created_at`)
SELECT
  `id`,
  `refunded_fen`,
  COALESCE(`refund_method`, 'cash'),
  COALESCE(NULLIF(`refund_reason`, ''), 'Historical refund'),
  COALESCE(`restocked`, false),
  COALESCE(`refunded_by`, `user_id`),
  COALESCE(`refunded_at`, `created_at`)
FROM `order`
WHERE `status` = 'refunded' AND `refunded_fen` > 0;
