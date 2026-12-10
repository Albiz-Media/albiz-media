-- Adds what no earlier migration creates, so a new database matches schema.prisma.
-- Each part does nothing where the database is already correct.

-- Notification ids number themselves
DO $$ BEGIN
  IF (SELECT column_default FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'Notification' AND column_name = 'id') IS NULL THEN
    CREATE SEQUENCE IF NOT EXISTS notification_id_seq;
    PERFORM setval('notification_id_seq', COALESCE((SELECT MAX("id") FROM "Notification"), 0) + 1, false);
    ALTER TABLE "Notification" ALTER COLUMN "id" SET DEFAULT nextval('notification_id_seq');
    ALTER SEQUENCE notification_id_seq OWNED BY "Notification"."id";
  END IF;
END $$;

-- Column settings
ALTER TABLE "Conversation" ALTER COLUMN "encryptionEnabled" SET DEFAULT false;
ALTER TABLE "SavedPost" ALTER COLUMN "userId" DROP DEFAULT;
ALTER TABLE "Short" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "StoryQuestionResponse" ALTER COLUMN "updatedAt" DROP DEFAULT;
DO $$ BEGIN
  IF (SELECT datetime_precision FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'audit_logs' AND column_name = 'createdAt') <> 3 THEN
    ALTER TABLE "audit_logs" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3);
  END IF;
END $$;
DO $$ BEGIN
  IF (SELECT datetime_precision FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'user_device_sessions' AND column_name = 'lastActiveAt') <> 3 THEN
    ALTER TABLE "user_device_sessions" ALTER COLUMN "lastActiveAt" SET DATA TYPE TIMESTAMP(3);
  END IF;
END $$;
DO $$ BEGIN
  IF (SELECT datetime_precision FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'user_device_sessions' AND column_name = 'createdAt') <> 3 THEN
    ALTER TABLE "user_device_sessions" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3);
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS "ActivityLog_createdAt_idx" ON "ActivityLog"("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "ActivityLog_eventType_idx" ON "ActivityLog"("eventType");
CREATE INDEX IF NOT EXISTS "ActivityLog_userId_createdAt_idx" ON "ActivityLog"("userId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "ActivityLog_eventType_createdAt_idx" ON "ActivityLog"("eventType", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "ActivityLogArchive_createdAt_idx" ON "ActivityLogArchive"("createdAt");
CREATE INDEX IF NOT EXISTS "AdCampaign_status_idx" ON "AdCampaign"("status");
CREATE INDEX IF NOT EXISTS "AdCampaign_startDate_endDate_idx" ON "AdCampaign"("startDate", "endDate");
CREATE INDEX IF NOT EXISTS "AdCampaignPlacement_campaignId_idx" ON "AdCampaignPlacement"("campaignId");
CREATE INDEX IF NOT EXISTS "AdCampaignPlacement_zoneId_idx" ON "AdCampaignPlacement"("zoneId");
CREATE UNIQUE INDEX IF NOT EXISTS "AdCampaignPlacement_campaignId_zoneId_key" ON "AdCampaignPlacement"("campaignId", "zoneId");
CREATE INDEX IF NOT EXISTS "AdCreative_campaignId_idx" ON "AdCreative"("campaignId");
CREATE INDEX IF NOT EXISTS "AdEvent_campaignId_type_idx" ON "AdEvent"("campaignId", "type");
CREATE INDEX IF NOT EXISTS "AdEvent_createdAt_idx" ON "AdEvent"("createdAt");
CREATE INDEX IF NOT EXISTS "AdEvent_userId_campaignId_createdAt_idx" ON "AdEvent"("userId", "campaignId", "createdAt");
CREATE INDEX IF NOT EXISTS "AdEvent_anonId_campaignId_createdAt_idx" ON "AdEvent"("anonId", "campaignId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "AdPlacementZone_key_key" ON "AdPlacementZone"("key");
CREATE INDEX IF NOT EXISTS "AdPlacementZone_isActive_idx" ON "AdPlacementZone"("isActive");
CREATE INDEX IF NOT EXISTS "AdPlacementZone_sortOrder_idx" ON "AdPlacementZone"("sortOrder");
CREATE INDEX IF NOT EXISTS "AdminNotification_type_title_createdAt_idx" ON "AdminNotification"("type", "title", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "BlobInfo_guid_key" ON "BlobInfo"("guid");
CREATE INDEX IF NOT EXISTS "BlobInfo_blobName_idx" ON "BlobInfo"("blobName");
CREATE INDEX IF NOT EXISTS "BlobInfo_source_idx" ON "BlobInfo"("source");
CREATE INDEX IF NOT EXISTS "BlobInfo_uploadedBy_idx" ON "BlobInfo"("uploadedBy");
CREATE INDEX IF NOT EXISTS "EmailCampaign_status_idx" ON "EmailCampaign"("status");
CREATE INDEX IF NOT EXISTS "EmailCampaign_createdAt_idx" ON "EmailCampaign"("createdAt");
CREATE INDEX IF NOT EXISTS "EmailCampaign_createdById_idx" ON "EmailCampaign"("createdById");
CREATE INDEX IF NOT EXISTS "EmailCampaignRecipient_campaignId_status_idx" ON "EmailCampaignRecipient"("campaignId", "status");
CREATE INDEX IF NOT EXISTS "EmailCampaignRecipient_userId_idx" ON "EmailCampaignRecipient"("userId");
CREATE INDEX IF NOT EXISTS "EmailCampaignRecipient_jobId_idx" ON "EmailCampaignRecipient"("jobId");
CREATE INDEX IF NOT EXISTS "EmailLog_to_idx" ON "EmailLog"("to");
CREATE INDEX IF NOT EXISTS "EmailLog_status_idx" ON "EmailLog"("status");
CREATE INDEX IF NOT EXISTS "EmailLog_createdAt_idx" ON "EmailLog"("createdAt");
CREATE INDEX IF NOT EXISTS "MaintenanceRun_task_startedAt_idx" ON "MaintenanceRun"("task", "startedAt" DESC);
CREATE INDEX IF NOT EXISTS "MaintenanceRun_startedAt_idx" ON "MaintenanceRun"("startedAt" DESC);
CREATE INDEX IF NOT EXISTS "Notification_recipientId_unread_idx" ON "Notification"("recipientId", "unread");
CREATE UNIQUE INDEX IF NOT EXISTS "Notification_type_userId_recipientId_postId_key" ON "Notification"("type", "userId", "recipientId", "postId");
CREATE INDEX IF NOT EXISTS "Post_userId_createdAt_idx" ON "Post"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "PostEngagement_userId_action_idx" ON "PostEngagement"("userId", "action");
CREATE INDEX IF NOT EXISTS "PostEngagement_postId_idx" ON "PostEngagement"("postId");
CREATE INDEX IF NOT EXISTS "PostEngagement_userId_postId_idx" ON "PostEngagement"("userId", "postId");
CREATE INDEX IF NOT EXISTS "PostEngagement_createdAt_idx" ON "PostEngagement"("createdAt");
CREATE INDEX IF NOT EXISTS "PostImpression_userId_seenAt_idx" ON "PostImpression"("userId", "seenAt");
CREATE INDEX IF NOT EXISTS "PostImpression_postId_idx" ON "PostImpression"("postId");
CREATE INDEX IF NOT EXISTS "PostImpression_postId_seenAt_idx" ON "PostImpression"("postId", "seenAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PostImpression_userId_postId_key" ON "PostImpression"("userId", "postId");
CREATE INDEX IF NOT EXISTS "PostLike_createdAt_idx" ON "PostLike"("createdAt");
CREATE INDEX IF NOT EXISTS "PostLike_postId_createdAt_idx" ON "PostLike"("postId", "createdAt");
CREATE INDEX IF NOT EXISTS "PostShareEvent_createdAt_idx" ON "PostShareEvent"("createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PushToken_token_key" ON "PushToken"("token");
CREATE INDEX IF NOT EXISTS "PushToken_userId_idx" ON "PushToken"("userId");
CREATE INDEX IF NOT EXISTS "ScheduledAlert_status_scheduledFor_idx" ON "ScheduledAlert"("status", "scheduledFor");
CREATE INDEX IF NOT EXISTS "ScheduledAlert_recipientId_status_idx" ON "ScheduledAlert"("recipientId", "status");
CREATE INDEX IF NOT EXISTS "ScheduledAlert_type_status_idx" ON "ScheduledAlert"("type", "status");
CREATE INDEX IF NOT EXISTS "ScheduledAlert_entityType_entityId_idx" ON "ScheduledAlert"("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "ScheduledAlert_jobId_idx" ON "ScheduledAlert"("jobId");
CREATE INDEX IF NOT EXISTS "Short_publishedAt_idx" ON "Short"("publishedAt");
CREATE INDEX IF NOT EXISTS "Short_userId_publishedAt_idx" ON "Short"("userId", "publishedAt");
CREATE INDEX IF NOT EXISTS "ShortWatchEvent_userId_createdAt_idx" ON "ShortWatchEvent"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "ShortWatchEvent_shortId_createdAt_idx" ON "ShortWatchEvent"("shortId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "SocialThread_connectionId_externalUserId_key" ON "SocialThread"("connectionId", "externalUserId");
CREATE UNIQUE INDEX IF NOT EXISTS "StoryLike_storyId_userId_key" ON "StoryLike"("storyId", "userId");
CREATE UNIQUE INDEX IF NOT EXISTS "StoryView_storyId_userId_key" ON "StoryView"("storyId", "userId");
CREATE INDEX IF NOT EXISTS "UserFollow_followingId_createdAt_idx" ON "UserFollow"("followingId", "createdAt");
CREATE INDEX IF NOT EXISTS "UserMute_userId_idx" ON "UserMute"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "UserMute_userId_mutedId_key" ON "UserMute"("userId", "mutedId");
CREATE INDEX IF NOT EXISTS "UserUnfollowEvent_followingId_createdAt_idx" ON "UserUnfollowEvent"("followingId", "createdAt");
CREATE INDEX IF NOT EXISTS "VisitorLog_createdAt_idx" ON "VisitorLog"("createdAt");
CREATE INDEX IF NOT EXISTS "content_reports_postId_idx" ON "content_reports"("postId");
CREATE INDEX IF NOT EXISTS "content_reports_status_idx" ON "content_reports"("status");
CREATE UNIQUE INDEX IF NOT EXISTS "content_reports_postId_reporterId_key" ON "content_reports"("postId", "reporterId");
CREATE UNIQUE INDEX IF NOT EXISTS "stripe_customers_userId_key" ON "stripe_customers"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "stripe_customers_stripeCustomerId_key" ON "stripe_customers"("stripeCustomerId");
CREATE INDEX IF NOT EXISTS "stripe_customers_stripeCustomerId_idx" ON "stripe_customers"("stripeCustomerId");
CREATE UNIQUE INDEX IF NOT EXISTS "stripe_invoices_stripeInvoiceId_key" ON "stripe_invoices"("stripeInvoiceId");
CREATE INDEX IF NOT EXISTS "stripe_invoices_userId_idx" ON "stripe_invoices"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "stripe_subscriptions_stripeSubscriptionId_key" ON "stripe_subscriptions"("stripeSubscriptionId");
CREATE INDEX IF NOT EXISTS "stripe_subscriptions_userId_idx" ON "stripe_subscriptions"("userId");
CREATE INDEX IF NOT EXISTS "stripe_subscriptions_status_idx" ON "stripe_subscriptions"("status");
CREATE UNIQUE INDEX IF NOT EXISTS "stripe_webhook_events_stripeEventId_key" ON "stripe_webhook_events"("stripeEventId");
CREATE INDEX IF NOT EXISTS "trending_topic_scores_scope_score_idx" ON "trending_topic_scores"("scope", "score");
CREATE INDEX IF NOT EXISTS "trending_topic_scores_computedAt_idx" ON "trending_topic_scores"("computedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "trending_topic_scores_tag_scope_key" ON "trending_topic_scores"("tag", "scope");
CREATE INDEX IF NOT EXISTS "verification_requests_userId_idx" ON "verification_requests"("userId");
CREATE INDEX IF NOT EXISTS "verification_requests_status_idx" ON "verification_requests"("status");

-- Links between tables
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"PushToken"'::regclass AND conname = 'PushToken_userId_fkey') THEN
    ALTER TABLE "PushToken" ADD CONSTRAINT "PushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryView"'::regclass AND conname = 'StoryView_storyId_fkey') THEN
    ALTER TABLE "StoryView" ADD CONSTRAINT "StoryView_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryView"'::regclass AND conname = 'StoryView_userId_fkey') THEN
    ALTER TABLE "StoryView" ADD CONSTRAINT "StoryView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryLike"'::regclass AND conname = 'StoryLike_storyId_fkey') THEN
    ALTER TABLE "StoryLike" ADD CONSTRAINT "StoryLike_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryLike"'::regclass AND conname = 'StoryLike_userId_fkey') THEN
    ALTER TABLE "StoryLike" ADD CONSTRAINT "StoryLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryPollVote"'::regclass AND conname = 'StoryPollVote_storyId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "StoryPollVote" DROP CONSTRAINT "StoryPollVote_storyId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryPollVote"'::regclass AND conname = 'StoryPollVote_storyId_fkey') THEN
    ALTER TABLE "StoryPollVote" ADD CONSTRAINT "StoryPollVote_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryPollVote"'::regclass AND conname = 'StoryPollVote_userId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "StoryPollVote" DROP CONSTRAINT "StoryPollVote_userId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryPollVote"'::regclass AND conname = 'StoryPollVote_userId_fkey') THEN
    ALTER TABLE "StoryPollVote" ADD CONSTRAINT "StoryPollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryQuestionResponse"'::regclass AND conname = 'StoryQuestionResponse_storyId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "StoryQuestionResponse" DROP CONSTRAINT "StoryQuestionResponse_storyId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryQuestionResponse"'::regclass AND conname = 'StoryQuestionResponse_storyId_fkey') THEN
    ALTER TABLE "StoryQuestionResponse" ADD CONSTRAINT "StoryQuestionResponse_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryQuestionResponse"'::regclass AND conname = 'StoryQuestionResponse_userId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "StoryQuestionResponse" DROP CONSTRAINT "StoryQuestionResponse_userId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"StoryQuestionResponse"'::regclass AND conname = 'StoryQuestionResponse_userId_fkey') THEN
    ALTER TABLE "StoryQuestionResponse" ADD CONSTRAINT "StoryQuestionResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"TrendingScore"'::regclass AND conname = 'TrendingScore_postId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "TrendingScore" DROP CONSTRAINT "TrendingScore_postId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"TrendingScore"'::regclass AND conname = 'TrendingScore_postId_fkey') THEN
    ALTER TABLE "TrendingScore" ADD CONSTRAINT "TrendingScore_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"PostShareEvent"'::regclass AND conname = 'PostShareEvent_postId_fkey') THEN
    ALTER TABLE "PostShareEvent" ADD CONSTRAINT "PostShareEvent_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"SocialThread"'::regclass AND conname = 'SocialThread_connectionId_fkey') THEN
    ALTER TABLE "SocialThread" ADD CONSTRAINT "SocialThread_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"SocialMessage"'::regclass AND conname = 'SocialMessage_threadId_fkey') THEN
    ALTER TABLE "SocialMessage" ADD CONSTRAINT "SocialMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "SocialThread"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"circle_upgrade_registrations"'::regclass AND conname = 'circle_upgrade_registrations_requestId_fkey') THEN
    ALTER TABLE "circle_upgrade_registrations" ADD CONSTRAINT "circle_upgrade_registrations_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "circle_upgrade_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"circle_upgrade_documents"'::regclass AND conname = 'circle_upgrade_documents_registrationId_fkey') THEN
    ALTER TABLE "circle_upgrade_documents" ADD CONSTRAINT "circle_upgrade_documents_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "circle_upgrade_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"circle_upgrade_documents"'::regclass AND conname = 'circle_upgrade_documents_requestId_fkey') THEN
    ALTER TABLE "circle_upgrade_documents" ADD CONSTRAINT "circle_upgrade_documents_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "circle_upgrade_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"AuthorSuggestion"'::regclass AND conname = 'AuthorSuggestion_adminId_fkey') THEN
    ALTER TABLE "AuthorSuggestion" ADD CONSTRAINT "AuthorSuggestion_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"AuthorSuggestion"'::regclass AND conname = 'AuthorSuggestion_authorId_fkey') THEN
    ALTER TABLE "AuthorSuggestion" ADD CONSTRAINT "AuthorSuggestion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"PostImpression"'::regclass AND conname = 'PostImpression_postId_fkey') THEN
    ALTER TABLE "PostImpression" ADD CONSTRAINT "PostImpression_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"PostImpression"'::regclass AND conname = 'PostImpression_userId_fkey') THEN
    ALTER TABLE "PostImpression" ADD CONSTRAINT "PostImpression_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"UserMute"'::regclass AND conname = 'UserMute_mutedId_fkey') THEN
    ALTER TABLE "UserMute" ADD CONSTRAINT "UserMute_mutedId_fkey" FOREIGN KEY ("mutedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"UserMute"'::regclass AND conname = 'UserMute_userId_fkey') THEN
    ALTER TABLE "UserMute" ADD CONSTRAINT "UserMute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"PostEngagement"'::regclass AND conname = 'PostEngagement_postId_fkey') THEN
    ALTER TABLE "PostEngagement" ADD CONSTRAINT "PostEngagement_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"PostEngagement"'::regclass AND conname = 'PostEngagement_userId_fkey') THEN
    ALTER TABLE "PostEngagement" ADD CONSTRAINT "PostEngagement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"AdCampaign"'::regclass AND conname = 'AdCampaign_createdById_fkey') THEN
    ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"AdCreative"'::regclass AND conname = 'AdCreative_campaignId_fkey') THEN
    ALTER TABLE "AdCreative" ADD CONSTRAINT "AdCreative_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AdCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"AdEvent"'::regclass AND conname = 'AdEvent_campaignId_fkey') THEN
    ALTER TABLE "AdEvent" ADD CONSTRAINT "AdEvent_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AdCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"AdCampaignPlacement"'::regclass AND conname = 'AdCampaignPlacement_campaignId_fkey') THEN
    ALTER TABLE "AdCampaignPlacement" ADD CONSTRAINT "AdCampaignPlacement_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AdCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"AdCampaignPlacement"'::regclass AND conname = 'AdCampaignPlacement_zoneId_fkey') THEN
    ALTER TABLE "AdCampaignPlacement" ADD CONSTRAINT "AdCampaignPlacement_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "AdPlacementZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"ScheduledAlert"'::regclass AND conname = 'ScheduledAlert_recipientId_fkey') THEN
    ALTER TABLE "ScheduledAlert" ADD CONSTRAINT "ScheduledAlert_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"ScheduledAlert"'::regclass AND conname = 'ScheduledAlert_createdById_fkey') THEN
    ALTER TABLE "ScheduledAlert" ADD CONSTRAINT "ScheduledAlert_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"EmailCampaign"'::regclass AND conname = 'EmailCampaign_createdById_fkey') THEN
    ALTER TABLE "EmailCampaign" ADD CONSTRAINT "EmailCampaign_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"EmailCampaignRecipient"'::regclass AND conname = 'EmailCampaignRecipient_campaignId_fkey') THEN
    ALTER TABLE "EmailCampaignRecipient" ADD CONSTRAINT "EmailCampaignRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "EmailCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"EmailCampaignRecipient"'::regclass AND conname = 'EmailCampaignRecipient_userId_fkey') THEN
    ALTER TABLE "EmailCampaignRecipient" ADD CONSTRAINT "EmailCampaignRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"verification_requests"'::regclass AND conname = 'verification_requests_userId_fkey') THEN
    ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"content_reports"'::regclass AND conname = 'content_reports_postId_fkey') THEN
    ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"content_reports"'::regclass AND conname = 'content_reports_reporterId_fkey') THEN
    ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"content_reports"'::regclass AND conname = 'content_reports_resolvedBy_fkey') THEN
    ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_resolvedBy_fkey" FOREIGN KEY ("resolvedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"audit_logs"'::regclass AND conname = 'audit_logs_actorId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_actorId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"audit_logs"'::regclass AND conname = 'audit_logs_actorId_fkey') THEN
    ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"audit_logs"'::regclass AND conname = 'audit_logs_targetId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_targetId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"audit_logs"'::regclass AND conname = 'audit_logs_targetId_fkey') THEN
    ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"Short"'::regclass AND conname = 'Short_userId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "Short" DROP CONSTRAINT "Short_userId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"Short"'::regclass AND conname = 'Short_userId_fkey') THEN
    ALTER TABLE "Short" ADD CONSTRAINT "Short_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"ShortWatchEvent"'::regclass AND conname = 'ShortWatchEvent_shortId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "ShortWatchEvent" DROP CONSTRAINT "ShortWatchEvent_shortId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"ShortWatchEvent"'::regclass AND conname = 'ShortWatchEvent_shortId_fkey') THEN
    ALTER TABLE "ShortWatchEvent" ADD CONSTRAINT "ShortWatchEvent_shortId_fkey" FOREIGN KEY ("shortId") REFERENCES "Short"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"user_device_sessions"'::regclass AND conname = 'user_device_sessions_userId_fkey' AND confupdtype <> 'c') THEN
    ALTER TABLE "user_device_sessions" DROP CONSTRAINT "user_device_sessions_userId_fkey";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"user_device_sessions"'::regclass AND conname = 'user_device_sessions_userId_fkey') THEN
    ALTER TABLE "user_device_sessions" ADD CONSTRAINT "user_device_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"stripe_customers"'::regclass AND conname = 'stripe_customers_userId_fkey') THEN
    ALTER TABLE "stripe_customers" ADD CONSTRAINT "stripe_customers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"stripe_subscriptions"'::regclass AND conname = 'stripe_subscriptions_userId_fkey') THEN
    ALTER TABLE "stripe_subscriptions" ADD CONSTRAINT "stripe_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"stripe_subscriptions"'::regclass AND conname = 'stripe_subscriptions_customer_fkey') THEN
    ALTER TABLE "stripe_subscriptions" ADD CONSTRAINT "stripe_subscriptions_customer_fkey" FOREIGN KEY ("userId") REFERENCES "stripe_customers"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"stripe_invoices"'::regclass AND conname = 'stripe_invoices_userId_fkey') THEN
    ALTER TABLE "stripe_invoices" ADD CONSTRAINT "stripe_invoices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"stripe_invoices"'::regclass AND conname = 'stripe_invoices_customer_fkey') THEN
    ALTER TABLE "stripe_invoices" ADD CONSTRAINT "stripe_invoices_customer_fkey" FOREIGN KEY ("userId") REFERENCES "stripe_customers"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = '"stripe_invoices"'::regclass AND conname = 'stripe_invoices_subscriptionId_fkey') THEN
    ALTER TABLE "stripe_invoices" ADD CONSTRAINT "stripe_invoices_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "stripe_subscriptions"("stripeSubscriptionId") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Only one waiting run of each repeating job. 20260707000001 applied this to every job
-- type, which blocked a second waiting email or push.
DROP INDEX IF EXISTS "Job_type_pending_unique";
DELETE FROM "Job" WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "type" ORDER BY "scheduledAt", "id") AS n FROM "Job"
    WHERE "status" = 'pending' AND "type" IN ('recompute-trending', 'social-reliability-sweep')
  ) d WHERE d.n > 1
);
CREATE UNIQUE INDEX "Job_type_pending_unique" ON "Job"("type")
  WHERE "status" = 'pending' AND "type" IN ('recompute-trending', 'social-reliability-sweep');
