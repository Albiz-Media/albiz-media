import { validateNewPassword } from "@/lib/password-breach";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/app/lib/auth-crypto";
import { sendEmail } from "@/app/lib/email";
import { welcomeTemplate } from "@/app/lib/email-templates";
import { rateLimit } from "@/lib/rate-limit";
import { extractIp } from "@/lib/audit";

// GET — fetch invite details by token (for the accept page)
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.json({ error: "Token is required" }, { status: 400 });
  }

  const invite = await prisma.userInvite.findUnique({ where: { token } });

  if (!invite || invite.status === "revoked") {
    return NextResponse.json({ error: "This invitation is no longer valid" }, { status: 404 });
  }
  if (invite.expiresAt < new Date()) {
    return NextResponse.json({ error: "This invitation has expired" }, { status: 400 });
  }

  // Check if this email already has an account
  const existingUser = await prisma.user.findUnique({ where: { email: invite.email } });

  return NextResponse.json({
    email: invite.email,
    role: invite.role,
    name: invite.name,
    hasAccount: !!existingUser,
  });
}

// POST — accept invite (create account or update role)
export async function POST(request: Request) {
  const ip = extractIp(request) ?? "unknown";
  const ipLimit = await rateLimit(`accept-invite:ip:${ip}`, 10, 15 * 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((ipLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const { token, name, password, handle: rawHandle, title, bio } = await request.json();

  if (!token) {
    return NextResponse.json({ error: "Token is required" }, { status: 400 });
  }

  const invite = await prisma.userInvite.findUnique({ where: { token } });

  if (!invite || invite.status === "revoked") {
    return NextResponse.json({ error: "This invitation is no longer valid" }, { status: 404 });
  }
  if (invite.status === "accepted") {
    return NextResponse.json({ error: "This invitation has already been used" }, { status: 400 });
  }
  if (invite.expiresAt < new Date()) {
    return NextResponse.json({ error: "This invitation has expired" }, { status: 400 });
  }

  const existingUser = await prisma.user.findUnique({ where: { email: invite.email } });

  let userId: number;

  if (existingUser) {
    // Update existing user's role; merge optional profile fields if supplied.
    const updateData: Record<string, any> = {
      role: invite.role as "NORMAL" | "CIRCLE" | "AUTHOR" | "ADMIN" | "EDITOR",
    };
    if (title !== undefined) updateData.title = title?.trim() ?? "";
    if (bio !== undefined) updateData.bio = bio?.trim() || null;
    await prisma.user.update({ where: { id: existingUser.id }, data: updateData });
    userId = existingUser.id;
  } else {
    // Require name + password for new accounts
    if (!name?.trim() || !password) {
      return NextResponse.json({ error: "Name and password are required" }, { status: 400 });
    }

    const finalName = name.trim();

    // Validate / normalize the chosen username (handle).
    let handle = (rawHandle ?? "").toString().trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (!handle) {
      handle = invite.email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "user";
    }
    if (handle.length < 3) {
      return NextResponse.json({ error: "Username must be at least 3 characters" }, { status: 400 });
    }
    if (handle.length > 20) handle = handle.slice(0, 20);

    const taken = await prisma.user.findUnique({ where: { handle } });
    if (taken) {
      // If the user explicitly supplied this handle, surface a useful error.
      if (rawHandle) {
        return NextResponse.json({ error: "That username is taken" }, { status: 400 });
      }
      handle = `${handle}${Date.now() % 10000}`;
    }

    const passwordProblem = await validateNewPassword(password);
    if (passwordProblem) {
      return NextResponse.json({ error: passwordProblem }, { status: 400 });
    }

    const hashed = await hashPassword(password);
    const maxId = await prisma.user.aggregate({ _max: { id: true } });
    const newId = (maxId._max.id ?? 0) + 1;

    const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    const now = new Date();
    const joinedDate = `${months[now.getMonth()]} ${now.getFullYear()}`;

    await prisma.user.create({
      data: {
        id: newId,
        name: finalName,
        email: invite.email,
        handle,
        password: hashed,
        title: title?.trim() || "",
        avatar: "",
        bio: bio?.trim() || null,
        joinedDate,
        role: invite.role as "NORMAL" | "CIRCLE" | "AUTHOR" | "ADMIN" | "EDITOR",
        emailVerified: new Date(),
      },
    });
    userId = newId;

    // Send welcome email
    const { subject, html } = welcomeTemplate({ name: finalName });
    sendEmail({ to: invite.email, subject, html, templateKey: "welcome" }).catch(() => {});
  }

  // Mark invite as accepted
  await prisma.userInvite.update({
    where: { id: invite.id },
    data: { status: "accepted" },
  });

  // Create EditorSectionAssignment records if this is an EDITOR invite
  if (invite.role === "EDITOR" && invite.metadata) {
    const meta = invite.metadata as { sectionIds?: number[]; canPublish?: boolean };
    if (Array.isArray(meta.sectionIds) && meta.sectionIds.length > 0) {
      await prisma.editorSectionAssignment.deleteMany({ where: { editorId: userId } });
      await prisma.editorSectionAssignment.createMany({
        data: meta.sectionIds.map((sectionId) => ({
          editorId: userId,
          sectionId,
          canPublish: meta.canPublish === true,
        })),
        skipDuplicates: true,
      });
    }
  }

  // Fetch the user to return session data
  const user = await prisma.user.findUnique({ where: { id: userId } });

  return NextResponse.json({
    success: true,
    user: {
      id: user!.id,
      name: user!.name,
      email: user!.email,
      handle: user!.handle,
      role: user!.role,
      avatar: user!.avatar,
      title: user!.title,
      verified: user!.verified,
      isPremium: user!.isPremium,
    },
  });
}
