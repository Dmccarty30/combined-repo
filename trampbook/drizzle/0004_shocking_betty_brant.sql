CREATE TABLE `user_watch_list` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`localNumber` int NOT NULL,
	`notifyJobCalls` boolean NOT NULL DEFAULT true,
	`notifyResignDates` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `user_watch_list_id` PRIMARY KEY(`id`)
);
