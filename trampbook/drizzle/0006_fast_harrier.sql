CREATE TABLE `apiKeys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(128) NOT NULL,
	`keyHash` varchar(128) NOT NULL,
	`keyPrefix` varchar(16) NOT NULL,
	`lastUsedAt` timestamp,
	`expiresAt` timestamp,
	`revoked` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `apiKeys_id` PRIMARY KEY(`id`),
	CONSTRAINT `apiKeys_keyHash_unique` UNIQUE(`keyHash`)
);
--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`title` varchar(255) NOT NULL DEFAULT 'New Chat',
	`model` varchar(128) DEFAULT 'llama3.2:3b',
	`systemPrompt` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `conversations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `loi_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`targetLocalNumber` int NOT NULL,
	`homeLocalNumber` int NOT NULL,
	`status` varchar(32) NOT NULL DEFAULT 'pending',
	`method` varchar(32) NOT NULL DEFAULT 'email',
	`selfCarried` int NOT NULL DEFAULT 0,
	`loiFileUrl` text,
	`loiFileKey` text,
	`expirationDate` varchar(32),
	`emailSentTo` varchar(320),
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `loi_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`conversationId` int NOT NULL,
	`role` enum('system','user','assistant') NOT NULL,
	`content` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`type` varchar(64) NOT NULL DEFAULT 'general',
	`title` varchar(500) NOT NULL,
	`message` text,
	`data` json,
	`isRead` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` varchar(255) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `push_subscriptions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sign_book_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`localNumber` int NOT NULL,
	`bookType` varchar(16) NOT NULL DEFAULT 'book2',
	`method` varchar(32) NOT NULL DEFAULT 'email',
	`status` varchar(32) NOT NULL DEFAULT 'pending',
	`submittedData` text,
	`credentialIds` text,
	`loiRequestId` int,
	`emailSentTo` varchar(320),
	`formUrl` text,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sign_book_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `user_credentials` ADD `credentialNumber` varchar(128);--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `dateOfBirth` varchar(16);--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `journeymanTicketDate` varchar(32);--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `ssnLast4` varchar(4);--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `lastEmployer` varchar(256);--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `cdlClass` varchar(8);--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `osha20` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `craneCert` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `dotMedicalCard` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `dotMedicalExpiration` varchar(32);--> statement-breakpoint
ALTER TABLE `user_profiles` DROP COLUMN `middleName`;--> statement-breakpoint
ALTER TABLE `user_profiles` DROP COLUMN `suffix`;--> statement-breakpoint
ALTER TABLE `user_profiles` DROP COLUMN `bookNumber`;