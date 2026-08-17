# SLIM Agent Skill Framework — Architecture

## Overview

SLIM evolves from a Q&A chatbot into a full autonomous agent that can ACT on behalf of users.
Forms are form-agnostic: DocuSign, PDF, web forms, email-based submissions — any format.

## Core Components

### 1. Tool Registry (`toolRegistry.ts`)

Pluggable tools SLIM can invoke:

- `send_email` — Send email on behalf of user (book signing, LOI requests, applications)
- `fill_form` — Auto-fill web forms using user profile data (bookmarklet enhanced)
- `fill_pdf` — Fill PDF forms programmatically (pdf-lib)
- `submit_web_form` — Submit forms via HTTP POST (online book signing portals)
- `sign_book` — Full book signing workflow (combines email/form/in-person guidance)
- `apply_job_call` — Apply to a job call (email contractor, submit online form)
- `request_loi` — Request Letter of Introduction from home local
- `lookup_local` — Get local info (address, email, requirements, resign dates)
- `check_job_board` — Query current job calls for a specific local
- `notify_user` — Send push/email/SMS notification to user
- `scrape_page` — Fetch and parse a webpage (for dynamic form detection)

### 2. Action Engine (`actionEngine.ts`)

- Receives intent + parameters from SLIM
- Validates user has necessary data (profile complete, etc.)
- Executes tool chain
- Logs every action to `agent_actions` table
- Sends notification to user with result
- Handles errors gracefully (retry once, then notify user)

### 3. Intent Detector (integrated into chat stream)

- SLIM's system prompt includes tool definitions (OpenAI function calling format)
- When user says "sign book 2 at Local 47" → SLIM returns tool_call
- When user says "what's the rate at Local 17?" → SLIM returns normal text
- Hybrid: SLIM can explain what it's doing while executing

### 4. Action Log (`agent_actions` table)

- id, userId, toolName, parameters (JSON), result (JSON), status, error, createdAt
- User can see history of all actions taken on their behalf
- Admin can audit all agent activity

### 5. User Data Layer

Existing user_profiles table has:

- firstName, lastName, dateOfBirth
- phone, email, streetAddress, city, state, zipCode
- homeLocal, cardNumber, classification, journeymanTicketDate
- duesCurrentThrough, ssnLast4, lastEmployer
- cdlClass, cdlNumber, cdlState, cdlExpiration
- osha10, osha20, osha30, craneCert, firstAidCprExpiration, dotMedicalCard

### 6. Form Detection & Mapping

- Web forms: DOM analysis (input names → profile field mapping)
- PDF forms: pdf-lib field extraction → profile mapping
- DocuSign: Pre-fill via API (future) or bookmarklet injection (current)
- Email-based: Template with user data interpolated

## Database Schema Additions

```sql
CREATE TABLE agent_actions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT NOT NULL,
  conversationId INT,
  toolName VARCHAR(64) NOT NULL,
  parameters TEXT NOT NULL, -- JSON
  result TEXT, -- JSON
  status VARCHAR(32) NOT NULL DEFAULT 'pending', -- pending, executing, completed, failed
  error TEXT,
  notificationSent BOOLEAN DEFAULT FALSE,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completedAt TIMESTAMP NULL
);

CREATE TABLE agent_tool_configs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  toolName VARCHAR(64) NOT NULL UNIQUE,
  displayName VARCHAR(128) NOT NULL,
  description TEXT,
  requiredFields TEXT, -- JSON array of user profile fields needed
  enabled BOOLEAN DEFAULT TRUE,
  riskLevel VARCHAR(16) DEFAULT 'low', -- low, medium, high
  requiresConfirmation BOOLEAN DEFAULT FALSE, -- high-risk actions need user OK
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

## Tool Definitions (for LLM function calling)

```json
[
  {
    "name": "sign_book",
    "description": "Sign Book 2 at a target IBEW local union. Handles email, online form, or provides in-person instructions.",
    "parameters": {
      "type": "object",
      "properties": {
        "targetLocal": { "type": "number", "description": "Local number to sign book at" },
        "bookType": { "type": "string", "enum": ["book1", "book2", "book3"], "default": "book2" }
      },
      "required": ["targetLocal"]
    }
  },
  {
    "name": "apply_job_call",
    "description": "Apply to a specific job call. Sends application email or submits online form.",
    "parameters": {
      "type": "object",
      "properties": {
        "localNumber": { "type": "number" },
        "contractor": { "type": "string" },
        "classification": { "type": "string" },
        "jobPostingId": { "type": "number" }
      },
      "required": ["localNumber"]
    }
  },
  {
    "name": "request_loi",
    "description": "Request a Letter of Introduction from the user's home local to send to a target local.",
    "parameters": {
      "type": "object",
      "properties": {
        "targetLocal": { "type": "number", "description": "Local that needs the LOI" },
        "method": { "type": "string", "enum": ["email", "fax", "self_carry"], "default": "email" }
      },
      "required": ["targetLocal"]
    }
  },
  {
    "name": "fill_form",
    "description": "Auto-fill a form (web, PDF, or DocuSign) with user profile data.",
    "parameters": {
      "type": "object",
      "properties": {
        "formUrl": { "type": "string", "description": "URL of the form to fill" },
        "formType": { "type": "string", "enum": ["web", "pdf", "docusign"] },
        "additionalData": { "type": "object", "description": "Any extra data not in profile" }
      },
      "required": ["formUrl"]
    }
  },
  {
    "name": "send_email",
    "description": "Send an email on behalf of the user (book signing, LOI request, job application).",
    "parameters": {
      "type": "object",
      "properties": {
        "to": { "type": "string" },
        "subject": { "type": "string" },
        "body": { "type": "string" },
        "purpose": { "type": "string", "enum": ["book_signing", "loi_request", "job_application", "general"] }
      },
      "required": ["to", "subject", "body"]
    }
  },
  {
    "name": "lookup_local",
    "description": "Get detailed information about an IBEW local (address, requirements, contacts, resign dates).",
    "parameters": {
      "type": "object",
      "properties": {
        "localNumber": { "type": "number" }
      },
      "required": ["localNumber"]
    }
  },
  {
    "name": "check_job_board",
    "description": "Check current job calls posted at a specific local.",
    "parameters": {
      "type": "object",
      "properties": {
        "localNumber": { "type": "number" }
      },
      "required": ["localNumber"]
    }
  },
  {
    "name": "notify_user",
    "description": "Send a notification to the user via push, email, or SMS.",
    "parameters": {
      "type": "object",
      "properties": {
        "message": { "type": "string" },
        "channel": { "type": "string", "enum": ["push", "email", "sms", "all"], "default": "push" },
        "priority": { "type": "string", "enum": ["low", "normal", "high"], "default": "normal" }
      },
      "required": ["message"]
    }
  }
]
```

## Integration Points

- Chat stream (`/api/chat/stream`) — enhanced to detect tool_calls in LLM response
- Existing email service (`server/emailService.ts`) — used by send_email tool
- Existing job automation (`server/jobCallAutomation.ts`) — enhanced with agent tools
- Existing book signing tables — updated by sign_book tool
- Existing LOI system — triggered by request_loi tool
- Bookmarklet (`/api/bookmarklet`) — enhanced for DocuSign/PDF detection
- MCP server — exposes all tools via Model Context Protocol for external agents

## Execution Flow

1. User says "Sign me up for Book 2 at Local 47"
2. SLIM detects intent → returns tool_call: sign_book({targetLocal: 47})
3. Action Engine:
   a. Looks up Local 47 requirements (signBook2 field in locals table)
   b. Checks user profile completeness
   c. Determines method (email/online/in-person)
   d. If email: composes email with user credentials, sends via Gmail SMTP
   e. If online: submits form via HTTP POST
   f. If in-person only: tells user what to bring and where to go
4. Logs action to agent_actions table
5. Notifies user: "Done. Signed Book 2 at Local 47 via email to <dispatch@ibew47.org>"
6. Creates entry in sign_book_submissions table
7. SLIM responds with confirmation + next steps

## Security Model

- All actions require authenticated user session
- High-risk actions (sending emails, submitting forms) logged with full audit trail
- User can view all actions taken on their behalf at /agent-history
- Admin can view all user actions
- Rate limiting: max 10 actions per hour per user
- No financial transactions (no payments, no money movement)
