import { sendEmail } from "@/app/lib/email";
import { deletionScheduledTemplate } from "@/app/lib/email-templates";
import { logActivity } from "@/lib/activity-logger";
import { blobStorageService } from "@/lib/blob-storage";
import { disableDomain } from "@/lib/domain-service";
import { recountFollowCountsSafe } from "@/lib/follow-counts";
import { enqueue } from "@/lib/job-queue";
import { prisma } from "@/lib/prisma";
import { endAllSessions } from "@/server/auth/sessions";

// Deleting an account: hidden at once, erased after 30 days, cancelled by
// signing in. The user row is emptied, not removed, so messages in other
// people's chats and kept records still point to "Albiz user".

export const DELETION_WAIT_DAYS = 30;
export const DELETED_NAME = "Albiz user";

/** An admin removes the role before such an account can be deleted. */
export const canDeleteSelf = (role: string) => !["ADMIN", "EDITOR", "UPLOADER"].includes(role);

const longDate = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function scheduleDeletion(userId: number) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!canDeleteSelf(user.role)) return { status: "staff" as const };

  const deletionAt = new Date(Date.now() + DELETION_WAIT_DAYS * 24 * 60 * 60_000);
  await prisma.user.update({
    where: { id: userId },
    data: {
      deactivatedAt: new Date(), // what hides the account
      reactivationDate: null,
      deletionScheduledAt: deletionAt,
      sessionVersion: { increment: 1 },
    },
  });
  await endAllSessions(userId, "DELETION_REQUESTED");

  disableDomain(userId, "Account deletion was requested", userId).catch((error) =>
    console.error("[account-deletion] disableDomain failed:", error),
  );
  logActivity({
    eventType: "DELETE_ACCOUNT",
    userId,
    userName: user.name,
    handle: user.handle,
    avatar: user.avatar || undefined,
    meta: `Requested, to be erased on ${longDate(deletionAt)}`,
  });
  const { subject, html } = deletionScheduledTemplate({ name: user.name, date: longDate(deletionAt) });
  await sendEmail({ to: user.email, subject, html, templateKey: "account-deletion" }).catch((error) =>
    console.error("[account-deletion] email not sent:", error),
  );

  return { status: "scheduled" as const, deletionAt };
}

/** The daily job. Returns how many accounts were erased. */
export async function purgeDueAccounts(limit = 20): Promise<number> {
  const due = await prisma.user.findMany({
    where: {
      deletionScheduledAt: { lte: new Date() },
      deactivatedAt: { not: null },
      deletedAt: null,
      role: { notIn: ["ADMIN", "EDITOR", "UPLOADER"] },
    },
    select: { id: true },
    orderBy: { deletionScheduledAt: "asc" },
    take: limit,
  });

  let erased = 0;
  const failed: number[] = [];
  for (const { id } of due) {
    try {
      if (await purgeAccount(id)) erased++;
    } catch (error) {
      console.error(`[account-deletion] could not erase user ${id}:`, error);
      failed.push(id);
    }
  }
  if (failed.length) throw new Error(`Could not erase users: ${failed.join(", ")}`);
  return erased;
}

/**
 * The blob name of a stored value, only when this user owns the folder it is in.
 * A profile field can hold any address, so it must not choose what gets deleted.
 */
function ownedBlobName(value: string | null | undefined, prefixes: string[]): string | null {
  if (!value || value.startsWith("/")) return null;
  const name = value.startsWith("http") ? blobStorageService.extractBlobName(value) : value;
  return name && prefixes.some((prefix) => name.startsWith(prefix)) ? name : null;
}

/** False when the account is not due, for instance because its owner came back. */
export async function purgeAccount(userId: number): Promise<boolean> {
  const affected = await prisma.userFollow.findMany({
    where: { OR: [{ followerId: userId }, { followingId: userId }] },
    select: { followerId: true, followingId: true },
  });

  const erased = await prisma.$transaction(
    async (tx) => {
      // Claiming the row first locks out a sign-in that cancels at the same moment.
      const claimed = await tx.user.updateMany({
        where: {
          id: userId,
          deletedAt: null,
          deactivatedAt: { not: null },
          deletionScheduledAt: { lte: new Date() },
        },
        data: { deletedAt: new Date() },
      });
      if (claimed.count === 0) return false;
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });

      // ── Uploaded files, noted before the rows that name them go ──
      const connections = await tx.socialConnection.findMany({ where: { userId }, select: { id: true } });
      const connectionIds = connections.map((c) => c.id);
      const prefixes = [`users/${userId}/`, `circle-upgrade/${userId}/`, ...connectionIds.map((id) => `social/${id}/`)];

      const uploads = await tx.blobInfo.findMany({
        where: { uploadedBy: userId, deletedAt: null, source: { not: "ads" } },
        select: { blobName: true },
      });
      const shorts = await tx.short.findMany({ where: { userId }, select: { videoUrl: true, thumbnailUrl: true } });
      const requests = await tx.circleUpgradeRequest.findMany({
        where: { userId },
        select: { documentUrl: true, documents: { select: { documentUrl: true } } },
      });
      const received = await tx.socialMessage.findMany({
        where: { connectionId: { in: connectionIds }, attachmentUrl: { not: null } },
        select: { attachmentUrl: true },
      });
      const referenced = [
        user.avatar,
        user.coverPhoto,
        ...shorts.flatMap((s) => [s.videoUrl, s.thumbnailUrl]),
        ...requests.flatMap((r) => [r.documentUrl, ...r.documents.map((d) => d.documentUrl)]),
        ...received.map((m) => m.attachmentUrl),
      ];
      const files = [
        ...new Set([
          ...uploads.map((u) => u.blobName),
          ...referenced.map((value) => ownedBlobName(value, prefixes)).filter((name) => name !== null),
        ]),
      ];

      // ── Chats: the person's own copy goes, the other side's copy stays ──
      await tx.message.deleteMany({ where: { conversation: { participantId: userId } } });
      await tx.conversation.deleteMany({ where: { participantId: userId } });
      await tx.message.updateMany({ where: { savedByUser: userId }, data: { savedByUser: null, savedAt: null } });
      await tx.conversation.updateMany({ where: { typingUserId: userId }, data: { typingUserId: null, typingAt: null } });

      // ── Own content (comments and likes on it go with it) ──
      const own = { where: { userId } };
      await tx.post.deleteMany(own);
      await tx.short.deleteMany(own);
      await tx.story.deleteMany(own);

      // ── What they did on other people's content ──
      await tx.postComment.deleteMany(own);
      await tx.shortComment.deleteMany(own);
      await tx.postLike.deleteMany(own);
      await tx.shortLike.deleteMany(own);
      await tx.savedPost.deleteMany(own);
      await tx.savedShort.deleteMany(own);
      await tx.storyView.deleteMany(own);
      await tx.storyLike.deleteMany(own);
      await tx.storyPollVote.deleteMany(own);
      await tx.storyQuestionResponse.deleteMany(own);

      // ── Profile and relationships ──
      await tx.userCollection.deleteMany(own);
      await tx.userExperience.deleteMany(own);
      await tx.userEducation.deleteMany(own);
      await tx.userSkill.deleteMany(own);
      await tx.userInterest.deleteMany(own);
      await tx.userCustomTab.deleteMany(own);
      await tx.userHighlight.deleteMany(own);
      await tx.userFollow.deleteMany({ where: { OR: [{ followerId: userId }, { followingId: userId }] } });
      await tx.userUnfollowEvent.deleteMany({ where: { OR: [{ followerId: userId }, { followingId: userId }] } });
      await tx.blockedUser.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
      await tx.userMute.deleteMany({ where: { OR: [{ userId }, { mutedId: userId }] } });
      await tx.circleUpgradeRequest.deleteMany(own);
      await tx.verificationRequest.deleteMany(own);
      await tx.userReport.deleteMany({ where: { OR: [{ reporterId: userId }, { reportedUserId: userId }] } });
      await tx.userReport.updateMany({ where: { resolvedBy: userId }, data: { resolvedBy: null } });
      await tx.authorSuggestion.deleteMany({ where: { OR: [{ authorId: userId }, { adminId: userId }] } });

      // ── Connected accounts, sign-ins and devices ──
      await tx.socialMessage.deleteMany({ where: { connectionId: { in: connectionIds } } });
      await tx.socialThread.deleteMany({ where: { connectionId: { in: connectionIds } } });
      await tx.socialConnection.deleteMany(own);
      await tx.account.deleteMany(own);
      await tx.session.deleteMany(own);
      await tx.userSession.deleteMany(own);
      await tx.authCode.deleteMany(own);
      await tx.pushToken.deleteMany(own);
      await tx.userDeviceSession.deleteMany(own);

      // ── Notifications and history ──
      await tx.notification.deleteMany({ where: { OR: [{ userId }, { recipientId: userId }] } });
      await tx.scheduledAlert.deleteMany({ where: { recipientId: userId } });
      await tx.feedSession.deleteMany(own);
      await tx.userRecPrefs.deleteMany(own);
      await tx.userActivityEvent.deleteMany({ where: { OR: [{ userId }, { targetUserId: userId }] } });
      await tx.userPreferenceOverride.deleteMany(own);
      await tx.userEventDailyCount.deleteMany(own);
      await tx.userActiveDay.deleteMany(own);
      await tx.userAffinity.deleteMany({ where: { OR: [{ userId }, { kind: "author", key: String(userId) }] } });
      await tx.postImpression.deleteMany(own);
      await tx.postEngagement.deleteMany(own);
      await tx.storyViewerDaily.deleteMany({ where: { OR: [{ viewerId: userId }, { authorId: userId }] } });
      await tx.userCountBackup.deleteMany(own);
      await tx.userInvite.deleteMany({ where: { email: user.email } });
      await tx.emailLog.deleteMany({ where: { to: user.email } });

      // ── Kept, but no longer says who ──
      await tx.shortWatchEvent.updateMany({ where: { userId }, data: { userId: null } });
      await tx.adEvent.updateMany({ where: { userId }, data: { userId: null } });
      await tx.postShareEvent.updateMany({ where: { userId }, data: { userId: null } });
      await tx.emailCampaignRecipient.updateMany({ where: { userId }, data: { userId: null, email: "", name: "" } });
      const unnamed = { userName: DELETED_NAME, handle: null, avatar: null, meta: null };
      await tx.activityLog.updateMany({ where: { userId }, data: unnamed });
      await tx.activityLogArchive.updateMany({ where: { userId }, data: unnamed });
      await tx.adminNotification.deleteMany({ where: { metadata: { path: ["userId"], equals: userId } } });

      await tx.user.update({
        where: { id: userId },
        data: {
          name: DELETED_NAME,
          // A hyphen cannot be chosen at sign-up, so this never collides.
          handle: `deleted-${userId}`,
          email: `deleted-${userId}@deleted.invalid`,
          originalEmail: null,
          password: "",
          title: "",
          avatar: "",
          image: null,
          role: "NORMAL",
          verified: false,
          isPremium: false,
          canPost: false,
          hasStory: false,
          bio: null,
          location: null,
          country: null,
          district: null,
          city: null,
          pincode: null,
          website: null,
          coverPhoto: null,
          joinedDate: null,
          followers: "0",
          followingCount: "0",
          followersCount: 0,
          followingCountInt: 0,
          customDomain: null,
          domainStatus: "PENDING",
          domainToken: null,
          domainProviderId: null,
          domainFailureReason: null,
          banReason: null,
          lastSeenAt: null,
          emailVerified: null,
          verificationToken: null,
          verificationTokenExpiry: null,
          resetPasswordToken: null,
          resetPasswordTokenExpiry: null,
          twoFactorEnabled: false,
          twoFactorEmailCode: null,
          twoFactorEmailCodeExpiry: null,
          notificationPrefs: undefined,
          countryCode: null,
          countrySource: null,
          countryUpdatedAt: null,
          gender: null,
          birthYear: null,
          deletionScheduledAt: null,
          sessionVersion: { increment: 1 },
          // publicKey stays: other people need it to read the messages they kept.
        },
      });
      await tx.$executeRaw`UPDATE "User" SET "notificationPrefs" = NULL WHERE id = ${userId}`;

      // Queued inside the transaction, so the file list cannot be lost.
      if (files.length) {
        await tx.job.create({
          data: { type: "delete-account-files", payload: { userId, files }, maxAttempts: 8, priority: 2 },
        });
      }
      return true;
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  if (!erased) return false;

  await recountFollowCountsSafe(
    [...new Set(affected.flatMap((e) => [e.followerId, e.followingId]))].filter((id) => id !== userId),
  );
  await enqueue("reconcile-counters", {}).catch(() => {});
  return true;
}

/** Someone else may still show the file: a chat attachment, a shared track. */
async function stillUsed(name: string): Promise<boolean> {
  const like = `%${name}%`;
  const [row] = await prisma.$queryRaw<{ used: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM "Message" WHERE "attachmentUrl" LIKE ${like})
        OR EXISTS (SELECT 1 FROM "Post" WHERE image LIKE ${like} OR content LIKE ${like})
        OR EXISTS (SELECT 1 FROM "ArticleContent" WHERE array_to_string(paragraphs, ' ') LIKE ${like})
        OR EXISTS (SELECT 1 FROM "MusicTrack" WHERE "audioUrl" LIKE ${like} OR "artworkUrl" LIKE ${like})
        AS used
  `;
  return row.used;
}

/** Removes the files of an erased account. Throws so the queue tries again. */
export async function deleteAccountFiles({ files }: { userId: number; files: string[] }): Promise<void> {
  if (!blobStorageService.isAvailable) throw new Error("File storage is not configured");

  let failed = 0;
  for (const name of files) {
    if (await stillUsed(name)) continue;
    try {
      await blobStorageService.deleteFile(name);
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode !== 404) {
        console.error(`[account-deletion] could not delete ${name}:`, error);
        failed++;
        continue;
      }
    }
    await prisma.blobInfo.updateMany({
      where: { blobName: name },
      data: { deletedAt: new Date(), filename: "deleted" },
    });
  }
  if (failed) throw new Error(`${failed} files could not be deleted`);
}
