-- Refund time limit, configured in Settings (0 = no limit).
ALTER TABLE `store`
  ADD COLUMN `refund_window_hours` INT NOT NULL DEFAULT 24;
