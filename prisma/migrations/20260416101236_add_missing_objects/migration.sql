-- Creates what later migrations expect but none created (it was added with "db push").
-- Every statement does nothing when the object already exists.

DO $$ BEGIN
  CREATE TYPE "ActivityEventType" AS ENUM ('SIGNUP', 'SIGNIN', 'DEACTIVATE', 'REACTIVATE', 'DELETE_ACCOUNT', 'CIRCLE_REQUEST', 'CIRCLE_APPROVED', 'CIRCLE_REJECTED', 'BAN', 'UNBAN', 'VERIFICATION_APPROVED', 'VERIFICATION_REJECTED', 'CONTENT_REPORTED', 'CONTENT_MODERATED', 'ARTICLE_SCHEDULED', 'ARTICLE_UNSCHEDULED', 'ARTICLE_PUBLISHED', 'ARTICLE_PUBLISH_FAILED', 'ALERT_SCHEDULED', 'ALERT_SENT', 'ALERT_CANCELLED', 'ALERT_FAILED', 'CAMPAIGN_CREATED', 'CAMPAIGN_SENT', 'CAMPAIGN_CANCELLED', 'CAMPAIGN_FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE "AdEventType" AS ENUM ('IMPRESSION', 'CLICK');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE "AdStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE "AdminNotificationType" AS ENUM ('NEW_USER', 'CIRCLE_UPGRADE', 'CONTENT_REPORT', 'AUTHOR_REQUEST', 'SYSTEM');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE "ContentReportStatus" AS ENUM ('PENDING', 'DISMISSED', 'ACTION_TAKEN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CIRCLE_WELCOME';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CIRCLE_PENDING';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CIRCLE_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'POST_REMOVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'NEW_POST';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'NEW_STORY';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MESSAGE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'VERIFICATION_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'VERIFICATION_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ARTICLE_PUBLISHED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SCHEDULED_ALERT';
DO $$ BEGIN
  CREATE TYPE "ScheduledAlertType" AS ENUM ('CUSTOM', 'PRE_PUBLISH_REMINDER', 'REVIEW_OVERDUE', 'APPROVAL_PENDING', 'SUBMISSION_REMINDER', 'INACTIVITY_REMINDER', 'DEADLINE_REMINDER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'EDITOR';
DO $$ BEGIN
  CREATE TYPE "VerificationRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "AdCampaign" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "advertiserName" TEXT NOT NULL,
    "advertiserEmail" TEXT,
    "status" "AdStatus" NOT NULL DEFAULT 'DRAFT',
    "budget" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "spent" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cpc" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "promoteType" TEXT NOT NULL DEFAULT 'custom',
    "promoteTargetId" INTEGER,
    "placements" TEXT[],
    "targetCountries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "targetTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "targetAudience" TEXT NOT NULL DEFAULT 'all',
    "pacing" TEXT NOT NULL DEFAULT 'even',
    "dailyBudget" DECIMAL(12,2),
    "frequencyCap" INTEGER NOT NULL DEFAULT 0,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmailCampaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "bodyHtml" TEXT NOT NULL,
    "audienceType" TEXT NOT NULL,
    "audienceFilter" JSONB,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scheduledAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "recipientCount" INTEGER NOT NULL DEFAULT 0,
    "deliveredCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" INTEGER NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmailLog" (
    "id" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "jobId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "stripe_invoices" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "stripeInvoiceId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "status" TEXT NOT NULL,
    "amountPaid" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "invoiceUrl" TEXT,
    "invoicePdf" TEXT,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stripe_invoices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdEvent" (
    "id" SERIAL NOT NULL,
    "campaignId" INTEGER NOT NULL,
    "creativeId" INTEGER,
    "type" "AdEventType" NOT NULL,
    "placement" TEXT NOT NULL,
    "userId" INTEGER,
    "anonId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdCreative" (
    "id" SERIAL NOT NULL,
    "campaignId" INTEGER NOT NULL,
    "imageUrl" TEXT,
    "headline" TEXT NOT NULL,
    "description" TEXT,
    "ctaText" TEXT NOT NULL DEFAULT 'Learn More',
    "ctaUrl" TEXT,
    "sponsorName" TEXT NOT NULL,
    "sponsorLogo" TEXT,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AdCreative_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ScheduledAlert" (
    "id" TEXT NOT NULL,
    "type" "ScheduledAlertType" NOT NULL,
    "recipientId" INTEGER NOT NULL,
    "entityType" TEXT,
    "entityId" INTEGER,
    "channels" JSONB NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "url" TEXT,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "jobId" TEXT,
    "createdById" INTEGER,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduledAlert_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PostEngagement" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "postId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "value" DOUBLE PRECISION NOT NULL DEFAULT 1.0,

    CONSTRAINT "PostEngagement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "trending_topic_scores" (
    "id" SERIAL NOT NULL,
    "tag" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'GLOBAL',
    "score" DOUBLE PRECISION NOT NULL,
    "velocity" DOUBLE PRECISION NOT NULL,
    "freshness" DOUBLE PRECISION NOT NULL,
    "participation" DOUBLE PRECISION NOT NULL,
    "popularity" DOUBLE PRECISION NOT NULL,
    "geo" DOUBLE PRECISION NOT NULL,
    "postCount" INTEGER NOT NULL,
    "authorCount" INTEGER NOT NULL,
    "engagementTotal" INTEGER NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trending_topic_scores_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "content_reports" (
    "id" SERIAL NOT NULL,
    "postId" INTEGER NOT NULL,
    "reporterId" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "description" TEXT,
    "status" "ContentReportStatus" NOT NULL DEFAULT 'PENDING',
    "resolvedBy" INTEGER,
    "resolvedAt" TIMESTAMP(3),
    "resolution" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SocialThread" (
    "id" SERIAL NOT NULL,
    "connectionId" INTEGER NOT NULL,
    "platform" TEXT,
    "externalUserId" TEXT NOT NULL,
    "externalHandle" TEXT,
    "externalAvatarUrl" TEXT,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SocialThread_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "stripe_subscriptions" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "stripeSubscriptionId" TEXT NOT NULL,
    "stripePriceId" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "interval" TEXT NOT NULL,
    "currentPeriodStart" TIMESTAMP(3) NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stripe_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "verification_requests" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "reason" TEXT,
    "status" "VerificationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedBy" INTEGER,
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdminNotification" (
    "id" SERIAL NOT NULL,
    "type" "AdminNotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "unread" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminNotification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmailCampaignRecipient" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" INTEGER,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "jobId" TEXT,
    "sentAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailCampaignRecipient_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "circle_upgrade_registrations" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "registrationType" "CircleDocumentType" NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "circle_upgrade_registrations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "BlobInfo" (
    "id" SERIAL NOT NULL,
    "guid" TEXT NOT NULL,
    "blobName" VARCHAR(500) NOT NULL,
    "container" VARCHAR(200) NOT NULL,
    "filename" VARCHAR(255) NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "size" BIGINT NOT NULL,
    "source" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "uploadedBy" INTEGER,
    "metadata" JSONB,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlobInfo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ActivityLogArchive" (
    "id" INTEGER NOT NULL,
    "eventType" "ActivityEventType" NOT NULL,
    "userId" INTEGER,
    "userName" TEXT,
    "handle" TEXT,
    "avatar" TEXT,
    "meta" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLogArchive_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "circle_upgrade_documents" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "registrationId" INTEGER,
    "documentUrl" TEXT NOT NULL,
    "documentType" "CircleDocumentType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "circle_upgrade_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AuthorSuggestion" (
    "id" SERIAL NOT NULL,
    "authorId" INTEGER NOT NULL,
    "adminId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "deadline" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthorSuggestion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ActivityLog" (
    "id" SERIAL NOT NULL,
    "eventType" "ActivityEventType" NOT NULL,
    "userId" INTEGER,
    "userName" TEXT,
    "handle" TEXT,
    "avatar" TEXT,
    "meta" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdPlacementZone" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "zone" TEXT NOT NULL DEFAULT 'body',
    "positionX" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "positionY" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdPlacementZone_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "UserUnfollowEvent" (
    "id" SERIAL NOT NULL,
    "followerId" INTEGER NOT NULL,
    "followingId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserUnfollowEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PostImpression" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "postId" INTEGER NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "position" INTEGER,
    "sessionId" TEXT,
    "device" TEXT,

    CONSTRAINT "PostImpression_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MaintenanceRun" (
    "id" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'success',
    "results" JSONB,
    "error" TEXT,
    "duration" INTEGER,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "MaintenanceRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "StoryView" (
    "id" SERIAL NOT NULL,
    "storyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryView_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "stripe_webhook_events" (
    "id" SERIAL NOT NULL,
    "stripeEventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stripe_webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PushToken" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "stripe_customers" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "stripeCustomerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stripe_customers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdminSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminSetting_pkey" PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS "StoryLike" (
    "id" SERIAL NOT NULL,
    "storyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "likedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryLike_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AdCampaignPlacement" (
    "id" SERIAL NOT NULL,
    "campaignId" INTEGER NOT NULL,
    "zoneId" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AdCampaignPlacement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PostShareEvent" (
    "id" SERIAL NOT NULL,
    "postId" INTEGER NOT NULL,
    "userId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostShareEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "UserMute" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "mutedId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserMute_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deactivatedAt" TIMESTAMP(3);
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "flagged" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "circle_upgrade_requests" ADD COLUMN IF NOT EXISTS "district" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "savedByUser" INTEGER;
ALTER TABLE "Story" ADD COLUMN IF NOT EXISTS "textItalic" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "originalEmail" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Story" ADD COLUMN IF NOT EXISTS "textBold" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "circle_upgrade_requests" ADD COLUMN IF NOT EXISTS "pincode" TEXT;
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "flagReason" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "postId" INTEGER;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "message" TEXT;
ALTER TABLE "SocialMessage" ADD COLUMN IF NOT EXISTS "direction" TEXT NOT NULL DEFAULT 'inbound';
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "deleted" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "edited" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "banReason" TEXT;
ALTER TABLE "SocialMessage" ADD COLUMN IF NOT EXISTS "threadId" INTEGER;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentType" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentName" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "country" TEXT;
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "countryCode" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "reactivationDate" TIMESTAMP(3);
ALTER TABLE "circle_upgrade_requests" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "editedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "birthYear" INTEGER;
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "contentScope" TEXT NOT NULL DEFAULT 'GLOBAL';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "notificationPrefs" JSONB;
ALTER TABLE "PostLike" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "countryCode" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "UserInvite" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "gender" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "pincode" TEXT;
ALTER TABLE "UserInterest" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Story" ADD COLUMN IF NOT EXISTS "shares" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Story" ADD COLUMN IF NOT EXISTS "textAlign" TEXT NOT NULL DEFAULT 'center';
ALTER TABLE "circle_upgrade_requests" ADD COLUMN IF NOT EXISTS "country" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "countrySource" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentUrl" TEXT;
ALTER TABLE "Story" ADD COLUMN IF NOT EXISTS "stickers" JSONB;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "circleWelcomeSeen" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentSize" INTEGER;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "countryUpdatedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "district" TEXT;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "participantId" INTEGER;
-- "Post"."createdAt" is indexed on 2026-06-29 but only added on 2026-07-09. On a database
-- that does not have it yet, add a marked placeholder; 20260709094000 removes it again.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'Post' AND column_name = 'createdAt') THEN
    ALTER TABLE "Post" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
    COMMENT ON COLUMN "Post"."createdAt" IS 'migration placeholder';
  END IF;
END $$;
