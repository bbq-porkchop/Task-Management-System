CREATE DATABASE IF NOT EXISTS `nodelogin` DEFAULT CHARACTER SET utf8 COLLATE
utf8_general_ci;
USE `nodelogin`;
CREATE TABLE IF NOT EXISTS `Users` (
`id` int(11) NOT NULL,
 `username` varchar(50) NOT NULL,
 `password` varchar(255) NOT NULL,
 `email` varchar(100) NOT NULL,
 `role` JSON NOT NULL,
 `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
 `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY `uq_users_email` (`email`),
 CONSTRAINT `chk_users_role_nonempty`
   CHECK (JSON_TYPE(`role`) = 'ARRAY' AND JSON_LENGTH(`role`) > 0)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8;
INSERT INTO `Users`
(`id`, `username`, `password`, `email`, `role`, `is_active`)
VALUES (
  1,
  'test',
  '$argon2id$v=19$m=19456,p=1,t=2$sde08uL2mNhtysZahKGxAw$2YcTKDug0QdNaNPAA5YTbAwJ+cO6OmFJKFR8btRBRBs',
  'test@test.com',
  JSON_ARRAY('Admin', 'Project Lead', 'Project Manager', 'Developer'),
  TRUE
);
ALTER TABLE `Users` ADD PRIMARY KEY (`id`);
ALTER TABLE `Users` MODIFY `id` int(11) NOT NULL
AUTO_INCREMENT,AUTO_INCREMENT=2;

CREATE USER IF NOT EXISTS 'tms_app'@'localhost'
IDENTIFIED BY 'P@ssw0rd123';

GRANT SELECT, INSERT, UPDATE
ON `nodelogin`.*
TO 'tms_app'@'localhost';

FLUSH PRIVILEGES;
