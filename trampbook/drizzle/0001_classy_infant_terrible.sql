CREATE TABLE `job_postings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`localNumber` int NOT NULL,
	`title` text,
	`description` text,
	`datePosted` text,
	`classification` varchar(128),
	`location` text,
	`sourceUrl` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`scrapedAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `job_postings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `locals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`localNumber` int NOT NULL,
	`city` varchar(255) NOT NULL DEFAULT '',
	`state` varchar(255) NOT NULL DEFAULT '',
	`address` text,
	`email` text,
	`phone` text,
	`website` text,
	`bookSignReq` text,
	`signBook2` text,
	`signResignInfo` text,
	`resignDates` text,
	`jobBoard` text,
	`jobBoardUrl` text,
	`jobLine` text,
	`signBook2Url` text,
	`lat` text,
	`lng` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `locals_id` PRIMARY KEY(`id`),
	CONSTRAINT `locals_localNumber_unique` UNIQUE(`localNumber`)
);
--> statement-breakpoint
CREATE TABLE `scrape_results` (
	`id` int AUTO_INCREMENT NOT NULL,
	`localNumber` int NOT NULL,
	`scrapeType` varchar(64) NOT NULL,
	`status` varchar(32) NOT NULL DEFAULT 'pending',
	`url` text,
	`rawHtml` text,
	`parsedData` json,
	`errorMessage` text,
	`scrapedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `scrape_results_id` PRIMARY KEY(`id`)
);
