CREATE TABLE `user_book_signings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`localNumber` int NOT NULL,
	`bookType` varchar(16) NOT NULL DEFAULT 'book2',
	`signedAt` timestamp NOT NULL DEFAULT (now()),
	`resignBy` timestamp,
	`status` varchar(32) NOT NULL DEFAULT 'active',
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_book_signings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_credentials` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`credentialType` varchar(64) NOT NULL,
	`label` varchar(255),
	`fileUrl` text NOT NULL,
	`fileKey` text NOT NULL,
	`mimeType` varchar(128),
	`fileSize` int,
	`expirationDate` varchar(32),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_credentials_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_profiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`firstName` varchar(128),
	`lastName` varchar(128),
	`middleName` varchar(128),
	`suffix` varchar(16),
	`phone` varchar(32),
	`email` varchar(320),
	`streetAddress` text,
	`city` varchar(128),
	`state` varchar(64),
	`zipCode` varchar(16),
	`homeLocal` int,
	`cardNumber` varchar(64),
	`classification` varchar(128),
	`bookNumber` varchar(64),
	`cdlNumber` varchar(64),
	`cdlState` varchar(32),
	`cdlExpiration` varchar(32),
	`firstAidCprExpiration` varchar(32),
	`osha10` boolean DEFAULT false,
	`osha30` boolean DEFAULT false,
	`duesCurrentThrough` varchar(32),
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_profiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_profiles_userId_unique` UNIQUE(`userId`)
);
