-- Migration: Merge manus-ai-server capabilities into PWA
-- Adds conversations, messages, and apiKeys tables for SLIM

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
CREATE TABLE `messages` (
  `id` int AUTO_INCREMENT NOT NULL,
  `conversationId` int NOT NULL,
  `role` enum('system','user','assistant') NOT NULL,
  `content` text NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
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
CREATE INDEX `idx_conversations_userId` ON `conversations` (`userId`);
--> statement-breakpoint
CREATE INDEX `idx_messages_conversationId` ON `messages` (`conversationId`);
--> statement-breakpoint
CREATE INDEX `idx_apiKeys_userId` ON `apiKeys` (`userId`);
