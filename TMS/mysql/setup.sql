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

CREATE TABLE IF NOT EXISTS `Application` (
  `App_ID` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `App_Acronym` VARCHAR(50) NOT NULL,
  `App_Name` VARCHAR(100) NOT NULL,
  `App_Description` TEXT NOT NULL,
  `App_Rnumber` INT UNSIGNED NOT NULL DEFAULT 0,
  `App_startDate` DATE NOT NULL,
  `App_endDate` DATE NOT NULL,
  `App_permit_Open` VARCHAR(50) NOT NULL,
  `App_permit_toDoList` VARCHAR(50) NOT NULL,
  `App_permit_Doing` VARCHAR(50) NOT NULL,
  `App_permit_Done` VARCHAR(50) NOT NULL,
  PRIMARY KEY (`App_ID`),
  UNIQUE KEY `uq_application_acronym` (`App_Acronym`),
  UNIQUE KEY `uq_application_name` (`App_Name`),
  CONSTRAINT `chk_application_dates`
    CHECK (`App_endDate` >= `App_startDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS `Plan` (
  `Plan_ID` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `Plan_MVP_name` VARCHAR(100) NOT NULL,
  `Plan_startDate` DATE NOT NULL,
  `Plan_endDate` DATE NOT NULL,
  `Plan_app_Acronym` VARCHAR(50) NOT NULL,
  PRIMARY KEY (`Plan_ID`),
  UNIQUE KEY `uq_plan_mvp_name` (`Plan_MVP_name`),
  UNIQUE KEY `uq_plan_name_app` (`Plan_MVP_name`, `Plan_app_Acronym`),
  KEY `idx_plan_app_acronym` (`Plan_app_Acronym`),
  CONSTRAINT `chk_plan_dates`
    CHECK (`Plan_endDate` >= `Plan_startDate`),
  CONSTRAINT `fk_plan_application_acronym`
    FOREIGN KEY (`Plan_app_Acronym`)
    REFERENCES `Application` (`App_Acronym`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS `Task` (
  `Task_id` VARCHAR(101) NOT NULL,
  `Task_name` VARCHAR(100) NOT NULL,
  `Task_description` TEXT,
  `Task_notes` TEXT,
  `Task_plan` VARCHAR(100) NOT NULL,
  `Task_app_Acronym` VARCHAR(50) NOT NULL,
  `Task_state` ENUM('open', 'todo', 'doing', 'done', 'closed') NOT NULL DEFAULT 'open',
  `Task_creator` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `Task_owner` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `Task_createDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`Task_id`),
  UNIQUE KEY `uq_task_name` (`Task_name`),
  KEY `idx_task_plan_app` (`Task_plan`, `Task_app_Acronym`),
  KEY `idx_task_app_acronym` (`Task_app_Acronym`),
  KEY `idx_task_creator` (`Task_creator`),
  KEY `idx_task_owner` (`Task_owner`),
  CONSTRAINT `fk_task_plan_application`
    FOREIGN KEY (`Task_plan`, `Task_app_Acronym`)
    REFERENCES `Plan` (`Plan_MVP_name`, `Plan_app_Acronym`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `fk_task_application_acronym`
    FOREIGN KEY (`Task_app_Acronym`)
    REFERENCES `Application` (`App_Acronym`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `fk_task_creator_user`
    FOREIGN KEY (`Task_creator`)
    REFERENCES `Users` (`id`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `fk_task_owner_user`
    FOREIGN KEY (`Task_owner`)
    REFERENCES `Users` (`id`)
    ON UPDATE CASCADE
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE USER IF NOT EXISTS 'tms_app'@'localhost'
IDENTIFIED BY 'P@ssw0rd123';

GRANT SELECT, INSERT, UPDATE
ON `nodelogin`.*
TO 'tms_app'@'localhost';

FLUSH PRIVILEGES;
