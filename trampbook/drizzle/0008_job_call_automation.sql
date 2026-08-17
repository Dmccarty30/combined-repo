-- Job Call Preferences
CREATE TABLE IF NOT EXISTS `job_call_preferences` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `userId` int NOT NULL,
  `classifications` text,
  `minWage` int,
  `preferredWage` int,
  `preferredSchedules` text,
  `excludeSchedules` text,
  `preferredStates` text,
  `excludeStates` text,
  `maxDistanceMiles` int,
  `preferredContractors` text,
  `excludeContractors` text,
  `requiresCdl` boolean DEFAULT false,
  `requiresDrugScreen` boolean DEFAULT true,
  `autoApplyEnabled` boolean NOT NULL DEFAULT false,
  `autoApplyMinWage` int,
  `autoApplyClassifications` text,
  `autoApplyLocals` text,
  `requiresApproval` boolean NOT NULL DEFAULT true,
  `priorityOnly` boolean DEFAULT false,
  `instantNotify` boolean DEFAULT true,
  `isActive` boolean NOT NULL DEFAULT true,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Job Call Applications
CREATE TABLE IF NOT EXISTS `job_call_applications` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `userId` int NOT NULL,
  `jobPostingId` int,
  `localNumber` int NOT NULL,
  `contractor` varchar(255),
  `classification` varchar(128),
  `wage` varchar(128),
  `schedule` varchar(128),
  `location` text,
  `numCalls` int,
  `jobBoardUrl` text,
  `status` varchar(32) NOT NULL DEFAULT 'matched',
  `applyMethod` varchar(32),
  `matchScore` int,
  `matchReasons` text,
  `matchedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `queuedAt` timestamp NULL,
  `approvedAt` timestamp NULL,
  `appliedAt` timestamp NULL,
  `acceptedAt` timestamp NULL,
  `declinedAt` timestamp NULL,
  `expiredAt` timestamp NULL,
  `emailSentTo` varchar(320),
  `formSubmittedUrl` text,
  `confirmationRef` varchar(128),
  `notes` text,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX idx_jcp_userId ON job_call_preferences(userId);
CREATE INDEX idx_jca_userId ON job_call_applications(userId);
CREATE INDEX idx_jca_status ON job_call_applications(status);
CREATE INDEX idx_jca_localNumber ON job_call_applications(localNumber);
CREATE INDEX idx_jca_matchedAt ON job_call_applications(matchedAt);
