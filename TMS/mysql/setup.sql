CREATE DATABASE IF NOT EXISTS `nodelogin` DEFAULT CHARACTER SET utf8 COLLATE
utf8_general_ci;
USE `nodelogin`;
CREATE TABLE IF NOT EXISTS `Users` (
`id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 `username` varchar(50) NOT NULL,
 `password` varchar(255) NOT NULL,
 `email` varchar(100) NOT NULL,
 `role` JSON NOT NULL,
 `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
 `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY (`id`),
 UNIQUE KEY `uq_users_email` (`email`),
 CONSTRAINT `chk_users_role_nonempty`
   CHECK (JSON_TYPE(`role`) = 'ARRAY' AND JSON_LENGTH(`role`) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;
INSERT IGNORE INTO `Users`
(`id`, `username`, `password`, `email`, `role`, `is_active`)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'test',
  '$argon2id$v=19$m=19456,p=1,t=2$sde08uL2mNhtysZahKGxAw$2YcTKDug0QdNaNPAA5YTbAwJ+cO6OmFJKFR8btRBRBs',
  'test@test.com',
  JSON_ARRAY('Admin', 'Project Lead', 'Project Manager', 'Developer'),
  TRUE
);
CREATE USER IF NOT EXISTS 'tms_app'@'localhost'
IDENTIFIED BY 'P@ssw0rd123';

GRANT SELECT, INSERT, UPDATE
ON `nodelogin`.*
TO 'tms_app'@'localhost';

FLUSH PRIVILEGES;
