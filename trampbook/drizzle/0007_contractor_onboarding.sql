-- Migration: Add contractor onboarding automation tables
-- Date: 2026-06-11

CREATE TABLE IF NOT EXISTS `contractors` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `name` varchar(256) NOT NULL,
  `shortName` varchar(64),
  `contactName` varchar(256),
  `contactEmail` varchar(320),
  `contactPhone` varchar(32),
  `address` text,
  `city` varchar(128),
  `state` varchar(64),
  `zipCode` varchar(16),
  `website` varchar(512),
  `notes` text,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `onboarding_packages` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `userId` int NOT NULL,
  `contractorId` int NOT NULL,
  `jobTitle` varchar(256),
  `jobLocation` text,
  `dispatchLocal` int,
  `orientationDate` varchar(32),
  `orientationTime` varchar(32),
  `orientationLocation` text,
  `paperworkDeadline` varchar(32),
  `drugTestDeadline` varchar(32),
  `status` varchar(32) NOT NULL DEFAULT 'pending',
  `checklist` text,
  `whatToBring` text,
  `notes` text,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `onboarding_forms` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `packageId` int NOT NULL,
  `userId` int NOT NULL,
  `formName` varchar(256) NOT NULL,
  `formType` varchar(64) NOT NULL DEFAULT 'docusign',
  `formNumber` varchar(64),
  `partLabel` varchar(32),
  `status` varchar(32) NOT NULL DEFAULT 'pending',
  `isOptional` boolean DEFAULT false,
  `fieldMapping` text,
  `externalUrl` text,
  `envelopeId` varchar(128),
  `completedAt` timestamp NULL,
  `notes` text,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `form_templates` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `templateName` varchar(256) NOT NULL,
  `formNumber` varchar(64),
  `category` varchar(64) NOT NULL DEFAULT 'general',
  `fields` text NOT NULL,
  `autoFillMapping` text,
  `isOptional` boolean DEFAULT false,
  `usageCount` int DEFAULT 0,
  `notes` text,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Seed the first form template: IBEW PAC Check-Off Authorization
INSERT INTO `form_templates` (`templateName`, `formNumber`, `category`, `fields`, `autoFillMapping`, `isOptional`, `notes`) VALUES (
  'IBEW PAC Check-Off Authorization',
  'Form 932',
  'pac',
  '[{"fieldName":"signature","fieldType":"signature","mapToProfile":"signature","required":true},{"fieldName":"date","fieldType":"date","mapToProfile":"currentDate","required":true},{"fieldName":"name","fieldType":"text","mapToProfile":"fullName","required":true},{"fieldName":"localUnionNo","fieldType":"text","mapToProfile":"homeLocal","required":true},{"fieldName":"cardNo","fieldType":"text","mapToProfile":"cardNumber","required":true}]',
  '{"name":"fullName","localUnionNo":"homeLocal","cardNo":"cardNumber","date":"currentDate"}',
  true,
  'Standard IBEW PAC deduction form ($0.05/hour). Optional for all contractors. Rev. 3-13.'
);

-- Seed Service Electric as first contractor
INSERT INTO `contractors` (`name`, `shortName`, `contactName`, `contactEmail`, `city`, `state`, `notes`) VALUES (
  'Service Electric Company',
  'SEC',
  'Brittany Romero',
  'brittany.romero@serviceelectricco.com',
  'Leesburg',
  'FL',
  'Orientation at Leesburg Facility-Administration Building, 31735 Executive Blvd, Leesburg, FL 34748. Training includes CBA review, videos, then flight to PR.'
);
