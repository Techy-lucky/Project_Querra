ALTER TABLE admins
  ADD COLUMN username VARCHAR(30) NULL AFTER full_name;

UPDATE admins
SET username = CONCAT('admin_', admin_id)
WHERE username IS NULL;

ALTER TABLE admins
  MODIFY username VARCHAR(30) NOT NULL,
  ADD UNIQUE KEY unique_admin_username (username);
