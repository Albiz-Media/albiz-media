"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  getOrCreateKeyPair,
  deriveSharedKey,
  decryptMessage,
  encryptMessage,
} from "./crypto";
import {
  RatchetSession,
  initSenderSession,
  initReceiverSession,
  ratchetEncrypt,
  ratchetDecrypt,
  saveRatchetSession,
  loadRatchetSession,
} from "./ratchet";
import { isNative } from "@/app/lib/capacitor";
import { useRealtimeEvents } from "./RealtimeProvider";

// --- Types ---

interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  fromMe: boolean;
  text: string;
  time: string;
  status: string;
  encrypted: boolean;
  iv: string | null;
  msgIndex: number;
  ratchetPublicKey: string | null;
  createdAt: string;
  updatedAt?: string;
  edited?: boolean;
  deleted?: boolean;
  editedAt?: string | null;
  savedByUser?: number | null;
  attachmentUrl?: string | null;
  attachmentType?: string | null;
  attachmentName?: string | null;
  attachmentSize?: number | null;
}

interface ChatConversation {
  id: number;
  userId: number;
  lastMessage: string;
  time: string;
  unreadCount: number;
  online: boolean;
  messages: ChatMessage[];
  updatedAt: string;
  typingUserId: number | null;
  typingAt: string | null;
  encryptionEnabled: boolean;
  muted: boolean;
  hasMoreMessages?: boolean;
  otherUserLastSeenAt: string | null;
  // Live, server-tracked WS connection presence. null = unknown (realtime
  // off or unreachable) — callers must fall back to the lastSeenAt heuristic.
  otherUserOnline?: boolean | null;
  user?: {
    id: number;
    name: string;
    handle: string;
    avatar: string;
    lastSeenAt: string | null;
    role: string;
    verified: boolean;
    title: string;
  };
}

// --- Hook ---

export function useChat(
  currentUserId: number,
  activeConversationId: number | null
) {
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState(false);
  const [messagesHasMore, setMessagesHasMore] = useState<Record<number, boolean>>({});
  const [loadingOlder, setLoadingOlder] = useState<Record<number, boolean>>({});
  const serverTimeRef     = useRef<string | null>(null);
  const conversationsRef  = useRef(conversations);
  conversationsRef.current = conversations;

  const activeConvIdRef = useRef(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  const lastTypingSentRef     = useRef<Record<number, number>>({});
  // Coalesces bursts of message:new/delivered/read realtime pokes (Phase 3)
  // into a single immediate poll() call instead of one per event.
  const pollDebounceRef       = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialLoadDoneRef    = useRef(false);
  // id → content version ("editedAt" or "createdAt"). A message is decrypted
  // once per version, so an edit (new editedAt) forces a re-decrypt but an
  // unchanged message re-sent by the poll is skipped.
  const decryptedVersions     = useRef<Map<number, string>>(new Map());
  const loadingOlderRef       = useRef<Set<number>>(new Set()); // dedupe concurrent older-page loads
  const pendingReadsRef       = useRef<Set<number>>(new Set()); // markRead calls awaiting server confirmation
  const inFlightReadsRef      = useRef<Set<number>>(new Set()); // markRead requests currently in flight (dedupe)

  // Identity key refs
  const identPrivKeyRef    = useRef<CryptoKey | null>(null);
  const identPubKeyB64Ref  = useRef<string | null>(null);

  // Legacy shared-key cache (for backward-compat decryption of pre-ratchet messages)
  const legacySharedKeyCache = useRef<Map<number, CryptoKey>>(new Map());
  const legacyKeySourceCache = useRef<Map<number, string>>(new Map()); // otherUserId → their pubKey

  // In-memory ratchet session cache (also backed by IndexedDB via ratchet.ts)
  const ratchetSessionCache = useRef<Map<number, RatchetSession>>(new Map());

  // --- Load identity key pair on mount ---

  useEffect(() => {
    if (typeof window === "undefined") return;
    getOrCreateKeyPair(currentUserId)
      .then(({ privateKey, publicKey }) => {
        identPrivKeyRef.current = privateKey;
        identPubKeyB64Ref.current = publicKey;
        fetch("/api/users/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: currentUserId, publicKey }),
        }).catch(() => {});
      })
      .catch(() => {});
  }, [currentUserId]);

  // --- Fetch other user's identity public key ---

  const getTheirIdentPubKey = useCallback(async (otherUserId: number): Promise<string | null> => {
    try {
      const res = await fetch(`/api/users/stats?userId=${otherUserId}`);
      if (!res.ok) return null;
      const data = await res.json();
      return data.publicKey || null;
    } catch {
      return null;
    }
  }, []);

  // --- Legacy shared key (for pre-ratchet messages) ---

  const getLegacySharedKey = useCallback(async (otherUserId: number): Promise<CryptoKey | null> => {
    if (!identPrivKeyRef.current) return null;
    try {
      const theirPub = await getTheirIdentPubKey(otherUserId);
      if (!theirPub) return null;

      const cached  = legacySharedKeyCache.current.get(otherUserId);
      const source  = legacyKeySourceCache.current.get(otherUserId);
      if (cached && source === theirPub) return cached;

      const key = await deriveSharedKey(identPrivKeyRef.current, theirPub);
      legacySharedKeyCache.current.set(otherUserId, key);
      legacyKeySourceCache.current.set(otherUserId, theirPub);
      return key;
    } catch {
      return null;
    }
  }, [getTheirIdentPubKey]);

  // --- Get or initialize ratchet session ---

  const getRatchetSession = useCallback(async (
    otherUserId: number,
    asInitiator: boolean,
    theirRatchetPubB64?: string, // required when asInitiator=false
  ): Promise<RatchetSession | null> => {
    if (!identPrivKeyRef.current) return null;

    // Memory cache
    const cached = ratchetSessionCache.current.get(otherUserId);
    if (cached?.ready) return cached;

    // IndexedDB
    const stored = await loadRatchetSession(otherUserId);
    if (stored?.ready) {
      ratchetSessionCache.current.set(otherUserId, stored);
      return stored;
    }

    // Initialize a new session
    const theirIdentPub = await getTheirIdentPubKey(otherUserId);
    if (!theirIdentPub) return null;

    let session: RatchetSession;
    if (asInitiator) {
      session = await initSenderSession(identPrivKeyRef.current, theirIdentPub, otherUserId);
    } else {
      if (!theirRatchetPubB64) return null;
      session = await initReceiverSession(
        identPrivKeyRef.current, theirIdentPub, theirRatchetPubB64, otherUserId
      );
    }

    ratchetSessionCache.current.set(otherUserId, session);
    await saveRatchetSession(session);
    return session;
  }, [getTheirIdentPubKey]);

  // --- Decrypt a single message (ratchet-aware with legacy fallback) ---

  const decryptSingleMessage = useCallback(async (
    msg: ChatMessage,
    otherUserId: number
  ): Promise<{ text: string; session?: RatchetSession }> => {
    if (!msg.encrypted || !msg.iv || !msg.text) return { text: msg.text };

    // Ratchet path
    if (msg.ratchetPublicKey !== null && msg.ratchetPublicKey !== undefined) {
      // Load existing session or initialize as responder
      let session = ratchetSessionCache.current.get(otherUserId)
        ?? await loadRatchetSession(otherUserId);

      if (!session || !session.ready) {
        // Responder: initialize from this first message's header
        const theirIdentPub = await getTheirIdentPubKey(otherUserId);
        if (!theirIdentPub || !identPrivKeyRef.current) {
          return { text: "[Encrypted message]" };
        }
        try {
          session = await initReceiverSession(
            identPrivKeyRef.current,
            theirIdentPub,
            msg.ratchetPublicKey,
            otherUserId
          );
        } catch {
          return { text: "[Encrypted message]" };
        }
      }

      try {
        const result = await ratchetDecrypt(
          session,
          { ratchetPublicKey: msg.ratchetPublicKey, msgIndex: msg.msgIndex ?? 0 },
          msg.text,
          msg.iv
        );
        return { text: result.plaintext, session: result.session };
      } catch {
        return { text: "[Encrypted message]" };
      }
    }

    // Legacy path (pre-ratchet messages — static ECDH shared key)
    try {
      const sharedKey = await getLegacySharedKey(otherUserId);
      if (!sharedKey) return { text: "[Encrypted message]" };
      const plaintext = await decryptMessage(sharedKey, msg.text, msg.iv);
      return { text: plaintext };
    } catch {
      return { text: "[Encrypted message]" };
    }
  }, [getTheirIdentPubKey, getLegacySharedKey]);

  // --- Decrypt a batch of messages in place (poll + older-page loads) ---
  // Advances the ratchet in id order; skips messages already decrypted at their
  // current version so re-sent rows aren't reprocessed. Skipped rows stay
  // ciphertext on the object and are reconciled by the merge (which keeps the
  // previously-decrypted plaintext).

  const decryptMessagesInPlace = useCallback(async (
    messages: ChatMessage[],
    otherUserId: number
  ) => {
    const sorted = [...messages].sort((a, b) => a.id - b.id);
    let sessionDirty = false;

    for (const msg of sorted) {
      if (!msg.encrypted) continue;
      const version = String(msg.editedAt ?? msg.createdAt ?? "");
      if (decryptedVersions.current.get(msg.id) === version) continue;

      const { text, session } = await decryptSingleMessage(msg, otherUserId);
      msg.text = text;
      msg.encrypted = false;

      if (session) {
        ratchetSessionCache.current.set(otherUserId, session);
        sessionDirty = true;
      }

      if (msg.id > 0) {
        decryptedVersions.current.set(msg.id, version);
        // Cap the map to avoid unbounded growth in long-lived sessions.
        if (decryptedVersions.current.size > 2000) {
          const oldest = decryptedVersions.current.keys().next().value;
          if (oldest !== undefined) decryptedVersions.current.delete(oldest);
        }
      }
    }

    if (sessionDirty) {
      const sess = ratchetSessionCache.current.get(otherUserId);
      if (sess) await saveRatchetSession(sess);
    }
  }, [decryptSingleMessage]);

  // --- Mark read ---
  // The single place a conversation's read-state gets persisted. Called
  // explicitly when a conversation is opened, and re-invoked from poll()
  // below whenever the server still reports unread messages for whichever
  // conversation is currently active — so it self-heals regardless of *how*
  // the conversation became active (list click, deep link, default
  // auto-select) or whether new messages arrived while it stayed open.

  const markRead = useCallback(async (conversationId: number) => {
    setConversations(prev =>
      prev.map(c => c.id === conversationId ? { ...c, unreadCount: 0 } : c)
    );
    pendingReadsRef.current.add(conversationId);

    // Poll ticks and explicit calls (list click + active-conversation catch-up
    // + pending-retry sweep) can overlap for the same id — only one request
    // for it should ever be in flight at a time.
    if (inFlightReadsRef.current.has(conversationId)) return;
    inFlightReadsRef.current.add(conversationId);

    try {
      const res = await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId }),
      });
      // A 4xx means this conversation isn't ours / no longer exists — retrying
      // won't help, so stop. Anything else (5xx) is left pending for retry.
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        pendingReadsRef.current.delete(conversationId);
      }
    } catch {
      // Network failure — left pending, retried once connectivity returns.
    } finally {
      inFlightReadsRef.current.delete(conversationId);
    }
  }, []);

  // --- Polling ---

  const poll = useCallback(async () => {
    if (typeof document !== "undefined" && document.hidden && !isNative) return;

    // Retry any read receipts that failed to reach the server earlier
    // (e.g. a network drop) — piggybacks the existing poll cadence instead
    // of a dedicated timer.
    if (pendingReadsRef.current.size > 0) {
      for (const id of Array.from(pendingReadsRef.current)) markRead(id);
    }

    try {
      const params = new URLSearchParams({ userId: String(currentUserId) });
      if (initialLoadDoneRef.current && serverTimeRef.current) {
        params.set("since", serverTimeRef.current);
      }
      const res = await fetch(`/api/conversations?${params}`);
      if (!res.ok) {
        setConversationsError(true);
        if (!initialLoadDoneRef.current) {
          setConversationsLoading(false);
        }
        return;
      }
      const data = await res.json();

      if (data.serverTime) serverTimeRef.current = data.serverTime;

      const rawConvos = data.conversations ?? data;
      if (!Array.isArray(rawConvos)) throw new Error("Invalid conversations response");
      const incoming: ChatConversation[] = rawConvos.map((c: any) => ({
        ...c,
        otherUserLastSeenAt: c.otherUserLastSeenAt ?? c.user?.lastSeenAt ?? null,
      }));

      // The active conversation is being looked at right now — if the server
      // still shows it unread (just opened, or a new message landed while it
      // stayed open), persist the read receipt and reflect it as read in this
      // response immediately, rather than letting the stale server value
      // flow into state and briefly reintroduce the badge.
      const activeId = activeConvIdRef.current;
      if (activeId != null) {
        const activeIncoming = incoming.find(c => c.id === activeId);
        if (activeIncoming && activeIncoming.unreadCount > 0) {
          activeIncoming.unreadCount = 0;
          markRead(activeId);
        }
      }

      // Decrypt encrypted messages in-order per conversation
      for (const conv of incoming) {
        await decryptMessagesInPlace(conv.messages, conv.userId);
      }

      if (incoming.length > 0) {
        // Seed "has older history" once per conversation from the newest page's
        // fullness; thereafter it's owned by loadOlderMessages.
        setMessagesHasMore(prev => {
          let changed = false;
          const next = { ...prev };
          for (const c of incoming) {
            if (!(c.id in next)) { next[c.id] = !!c.hasMoreMessages; changed = true; }
          }
          return changed ? next : prev;
        });
        // Always merge at the message level so older paged-in history and
        // already-decrypted plaintext survive each poll (incremental or full).
        setConversations(prev =>
          prev.length === 0 ? incoming : mergeConversations(prev, incoming)
        );
      }
      initialLoadDoneRef.current = true;
      setConversationsLoading(false);
      setConversationsError(false);
    } catch {
      // Keep polling automatically, but expose an initial failure so the UI
      // does not present a network/server error as an empty inbox.
      setConversationsError(true);
      if (!initialLoadDoneRef.current) setConversationsLoading(false);
    }
  }, [currentUserId, decryptMessagesInPlace, markRead]);

  // Stable access to the latest poll() for the realtime handler below,
  // which is itself stable (empty deps) and so must not close over poll
  // directly — same ref pattern already used for conversationsRef etc.
  const pollRef = useRef(poll);
  pollRef.current = poll;

  // Initial load only — HTTP, not realtime's job. Ongoing freshness while
  // connected comes entirely from the realtime-triggered polls below; the
  // connection-aware recovery interval (after useRealtimeEvents, where
  // isConnected is available) is the only other thing that calls poll().
  useEffect(() => {
    poll();
  }, [poll]);

  // --- Typing indicator ---

  const setTyping = useCallback((conversationId: number) => {
    const now  = Date.now();
    const last = lastTypingSentRef.current[conversationId] ?? 0;
    if (now - last < 2000) return;
    lastTypingSentRef.current[conversationId] = now;
    fetch("/api/conversations/typing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, userId: currentUserId }),
    }).catch(() => {});
  }, [currentUserId]);

  // Explicitly clear the recipient-side typing marker (on send, or when leaving
  // the conversation) so "typing…" disappears immediately instead of waiting
  // out the 3s timeout.
  const stopTyping = useCallback((conversationId: number) => {
    lastTypingSentRef.current[conversationId] = 0;
    fetch("/api/conversations/typing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, userId: currentUserId, typing: false }),
    }).catch(() => {});
  }, [currentUserId]);

  const isTyping = useCallback((conversationId: number): boolean => {
    const conv = conversationsRef.current.find(c => c.id === conversationId);
    if (!conv?.typingUserId || !conv.typingAt) return false;
    if (conv.typingUserId === currentUserId) return false;
    return Date.now() - new Date(conv.typingAt).getTime() < 3000;
  }, [currentUserId]);

  // Realtime delivery (docs/websocket-architecture-comparison.md §12,
  // Phases 2-3). No-op entirely when NEXT_PUBLIC_REALTIME_ENABLED isn't
  // "true" — the poll remains the only source of truth either way.
  const { isConnected } = useRealtimeEvents(useCallback((event, payload) => {
    // Typing: patches the same typingUserId/typingAt fields the poll
    // already maintains, ahead of the next poll tick.
    if (event === "typing") {
      const p = payload as { conversationId: number; userId: number; typing: boolean };
      setConversations(prev => prev.map(c =>
        c.id === p.conversationId
          ? { ...c, typingUserId: p.typing ? p.userId : null, typingAt: p.typing ? new Date().toISOString() : null }
          : c
      ));
      return;
    }

    // message:new/delivered/read: a pure "re-poll now" nudge, not a second
    // data path — the existing poll()'s decrypt/merge/dedup logic is still
    // what actually updates message state. Debounced so a burst of events
    // (e.g. send + near-instant delivered flip) triggers one poll, not several.
    if (event === "message:new" || event === "message:delivered" || event === "message:read" || event === "connected") {
      if (pollDebounceRef.current) clearTimeout(pollDebounceRef.current);
      pollDebounceRef.current = setTimeout(() => pollRef.current(), 150);
    }
  }, []));

  useEffect(() => {
    return () => {
      if (pollDebounceRef.current) clearTimeout(pollDebounceRef.current);
    };
  }, []);

  // Connection-aware polling. While disconnected (including the whole time
  // the feature flag is off, which preserves today's behavior exactly), this
  // is a controlled-recovery net: realtime-triggered polls aren't arriving at
  // all, so HTTP is the only thing keeping data fresh.
  //
  // While connected, this still runs, but at a deliberately slow 120s
  // "reconciliation" cadence — not the always-on 1.5s/5s this replaced. It
  // exists for one specific, narrow edge case: a single poke frame lost
  // without the socket itself closing (e.g. a transient server-side send
  // failure) would never trigger reconnection, so nothing else would notice.
  // 120s bounds the staleness that edge case can cause to one interval, at
  // ~0.5 req/min — negligible next to the realtime-triggered polls doing the
  // real work. A poll is always a full, since-cursor resync (idempotent by
  // construction), so this running alongside an event-triggered poll never
  // double-applies anything — it's a no-op resync if nothing was missed.
  useEffect(() => {
    const intervalMs = isConnected ? 120_000 : (activeConversationId ? 5_000 : 15_000);
    const id = setInterval(poll, intervalMs);
    return () => clearInterval(id);
  }, [isConnected, poll, activeConversationId]);

  // --- Send message ---
  // Returns the confirmed server messageId on success, or null on failure.
  // The caller uses this to swap the optimistic temp-ID for the real one and
  // to surface a "failed" state when the network request does not resolve.

  const sendMessage = useCallback(
    async (toUserId: number, text: string, storyImage?: string): Promise<{ messageId: number } | null> => {
      const conv        = conversationsRef.current.find(c => c.id === activeConvIdRef.current);
      const shouldEncrypt = conv?.encryptionEnabled ?? false;

      const body: Record<string, unknown> = {
        fromUserId: currentUserId,
        toUserId,
        text,
      };
      if (storyImage) body.storyImage = storyImage;

      if (shouldEncrypt) {
        // Encryption is ON for this thread — the message MUST NOT go out in
        // cleartext. If we can't encrypt (identity key not loaded, no ratchet
        // session, or the ratchet errors), fail the send so it surfaces as a
        // retryable "failed" bubble — never fall through to a plaintext send.
        try {
          if (!identPrivKeyRef.current) {
            throw new Error("Identity key unavailable");
          }
          const session = await getRatchetSession(toUserId, true);
          if (!session) {
            throw new Error("Encryption session unavailable");
          }
          const result = await ratchetEncrypt(session, text);
          await saveRatchetSession(result.session);
          ratchetSessionCache.current.set(toUserId, result.session);
          body.text             = result.ciphertext;
          body.encrypted        = true;
          body.iv               = result.iv;
          body.msgIndex         = result.msgIndex;
          body.ratchetPublicKey = result.ratchetPublicKey;
        } catch (err) {
          console.error("Message encryption failed — not sent:", err);
          return null;
        }
      }

      try {
        const SEND_TIMEOUT_MS = 15_000;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
        const res = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) return null;
        const data = await res.json();
        return typeof data.messageId === "number" ? { messageId: data.messageId } : null;
      } catch {
        return null;
      }
    },
    [currentUserId, getRatchetSession]
  );

  // --- Toggle encryption ---

  const toggleEncryption = useCallback((conversationId: number) => {
    setConversations(prev =>
      prev.map(c =>
        c.id === conversationId ? { ...c, encryptionEnabled: !c.encryptionEnabled } : c
      )
    );
    const conv = conversationsRef.current.find(c => c.id === conversationId);
    const next = !(conv?.encryptionEnabled ?? true);
    fetch("/api/conversations", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, encryptionEnabled: next }),
    }).catch(() => {});
  }, []);

  // --- Toggle mute (personal preference, never mirrored) ---

  const toggleMute = useCallback((conversationId: number) => {
    setConversations(prev =>
      prev.map(c => (c.id === conversationId ? { ...c, muted: !c.muted } : c))
    );
    const conv = conversationsRef.current.find(c => c.id === conversationId);
    const next = !(conv?.muted ?? false);
    fetch(`/api/conversations/${conversationId}/mute`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ muted: next }),
    }).catch(() => {});
  }, []);

  // --- Load older messages (cursor pagination) ---

  const loadOlderMessages = useCallback(async (conversationId: number): Promise<boolean> => {
    if (loadingOlderRef.current.has(conversationId)) return false;
    const conv = conversationsRef.current.find(c => c.id === conversationId);
    if (!conv || conv.messages.length === 0) return false;

    // Oldest persisted (positive-id) message is the cursor.
    let oldestId = Infinity;
    for (const m of conv.messages) if (m.id > 0 && m.id < oldestId) oldestId = m.id;
    if (!isFinite(oldestId)) return false;

    loadingOlderRef.current.add(conversationId);
    setLoadingOlder(prev => ({ ...prev, [conversationId]: true }));
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages?before=${oldestId}&limit=50`);
      if (!res.ok) return false;
      const data = await res.json();
      const older: ChatMessage[] = data.messages ?? [];
      await decryptMessagesInPlace(older, conv.userId);

      setConversations(prev => prev.map(c => {
        if (c.id !== conversationId) return c;
        const byId = new Map<number, ChatMessage>();
        for (const m of older) byId.set(m.id, m);
        for (const m of c.messages) byId.set(m.id, m); // existing wins (already decrypted / newer)
        return { ...c, messages: [...byId.values()].sort((a, b) => a.id - b.id) };
      }));
      setMessagesHasMore(prev => ({ ...prev, [conversationId]: !!data.hasMore }));
      return true;
    } catch {
      return false;
    } finally {
      loadingOlderRef.current.delete(conversationId);
      setLoadingOlder(prev => ({ ...prev, [conversationId]: false }));
    }
  }, [decryptMessagesInPlace]);

  // --- Server-side conversation search ---
  // Hits the DB directly (participant name/handle, preview, and full message-body
  // text) with a LIMIT, then merges matches into live state so they render and
  // stay synchronized by the normal poll. Never requires the full list loaded.

  const searchServerConversations = useCallback(async (query: string) => {
    const q = query.trim();
    if (!q) return;
    try {
      const res = await fetch(`/api/conversations/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) return;
      const data = await res.json();
      const rawConvos = data.conversations ?? [];
      if (!Array.isArray(rawConvos) || rawConvos.length === 0) return;

      const incoming: ChatConversation[] = rawConvos.map((c: any) => ({
        ...c,
        otherUserLastSeenAt: c.otherUserLastSeenAt ?? c.user?.lastSeenAt ?? null,
      }));
      for (const conv of incoming) {
        await decryptMessagesInPlace(conv.messages, conv.userId);
      }

      setMessagesHasMore(prev => {
        let changed = false;
        const next = { ...prev };
        for (const c of incoming) {
          if (!(c.id in next)) { next[c.id] = !!c.hasMoreMessages; changed = true; }
        }
        return changed ? next : prev;
      });
      setConversations(prev =>
        prev.length === 0 ? incoming : mergeConversations(prev, incoming)
      );
    } catch {
      // Best-effort — instant client-side filtering still covers loaded threads.
    }
  }, [decryptMessagesInPlace]);

  // --- Force refresh ---

  const forceRefresh = useCallback(() => {
    serverTimeRef.current      = null;
    initialLoadDoneRef.current = false;
    setConversationsLoading(true);
    setConversationsError(false);
    setMessagesHasMore({});
    poll();
  }, [poll]);

  // --- Edit message ---
  // In the Double Ratchet, editing re-encrypts with the CURRENT chain state
  // (not the original message key, which has been deleted).  The server stores
  // the new ciphertext/IV and marks it as edited.

  const editMessage = useCallback((messageId: number, newText: string) => {
    // Find message metadata in local state
    const allConvs = conversationsRef.current;
    let wasEncrypted = false;
    let otherUserId: number | null = null;
    let hadRatchetPub: string | null = null;

    for (const c of allConvs) {
      const found = c.messages.find(m => m.id === messageId);
      if (found) {
        wasEncrypted = found.encrypted || !!found.ratchetPublicKey;
        otherUserId  = c.userId;
        hadRatchetPub = found.ratchetPublicKey ?? null;
        break;
      }
    }

    // Optimistic local update
    setConversations(prev =>
      prev.map(c => ({
        ...c,
        messages: c.messages.map(m =>
          m.id === messageId ? { ...m, text: newText, edited: true } : m
        ),
      }))
    );

    const doEdit = async () => {
      let payload: Record<string, unknown> = { text: newText };

      if (wasEncrypted && otherUserId !== null) {
        if (hadRatchetPub) {
          // Ratchet path: encrypt with current sending chain
          const session = ratchetSessionCache.current.get(otherUserId)
            ?? await loadRatchetSession(otherUserId);
          if (!session?.sendChainKey) {
            throw new Error("Encryption session unavailable — edit not sent");
          }
          const result = await ratchetEncrypt(session, newText);
          await saveRatchetSession(result.session);
          ratchetSessionCache.current.set(otherUserId, result.session);
          payload = {
            text:             result.ciphertext,
            encrypted:        true,
            iv:               result.iv,
            msgIndex:         result.msgIndex,
            ratchetPublicKey: result.ratchetPublicKey,
          };
        } else {
          // Legacy path: re-encrypt with static shared key
          const sharedKey = await getLegacySharedKey(otherUserId);
          if (!sharedKey) {
            throw new Error("Encryption key unavailable — edit not sent");
          }
          const { ciphertext, iv } = await encryptMessage(sharedKey, newText);
          payload = { text: ciphertext, encrypted: true, iv };
        }
      }

      await fetch(`/api/messages/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    };

    doEdit().catch(() => {});
  }, [getLegacySharedKey]);

  // --- Delete message ---

  const deleteMessage = useCallback((messageId: number) => {
    setConversations(prev =>
      prev.map(c => ({
        ...c,
        messages: c.messages.map(m =>
          m.id === messageId ? { ...m, deleted: true, text: "" } : m
        ),
      }))
    );
    fetch(`/api/messages/${messageId}`, { method: "DELETE" }).catch(() => {});
  }, []);

  // --- Clear chat ---

  const clearChat = useCallback((conversationId: number) => {
    setConversations(prev =>
      prev.map(c =>
        c.id === conversationId ? { ...c, messages: [], lastMessage: "" } : c
      )
    );
    fetch(`/api/conversations/${conversationId}/clear`, { method: "POST" }).catch(() => {});
  }, []);

  // --- Save / unsave message ---

  const saveMessage = useCallback((messageId: number, saved: boolean) => {
    setConversations(prev =>
      prev.map(c => ({
        ...c,
        messages: c.messages.map(m =>
          m.id === messageId ? { ...m, savedByUser: saved ? currentUserId : null } : m
        ),
      }))
    );
    const method = saved ? "POST" : "DELETE";
    fetch(`/api/messages/${messageId}/save`, { method }).catch(() => {});
    // Let Saved → Chats update immediately (same tab) and in other tabs (storage).
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("albiz-saved-changed"));
      try { localStorage.setItem("albiz-saved-ping", String(Date.now())); } catch {}
    }
  }, [currentUserId]);

  return {
    conversations,
    conversationsLoading,
    conversationsError,
    isTyping,
    sendMessage,
    markRead,
    setTyping,
    stopTyping,
    toggleEncryption,
    toggleMute,
    forceRefresh,
    editMessage,
    deleteMessage,
    clearChat,
    saveMessage,
    loadOlderMessages,
    searchServerConversations,
    messagesHasMore,
    loadingOlder,
    serverTime: serverTimeRef.current,
  };
}

// --- Merge logic ---

// Union two message lists by id. Server rows win for any id they carry (so
// status / edit / delete propagate), EXCEPT an unchanged encrypted row is
// reconciled against the already-decrypted copy we hold so plaintext is never
// lost. Older paged-in messages present only in `prev` are preserved. The
// result is ordered by id (chronological; server ids are monotonic).
function mergeMessageLists(
  prevMsgs: ChatMessage[],
  incMsgs: ChatMessage[]
): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const m of prevMsgs) byId.set(m.id, m);
  for (const m of incMsgs) {
    const prev = byId.get(m.id);
    if (m.encrypted && prev && prev.encrypted === false) {
      // Skipped by decrypt (already handled at this version): keep plaintext,
      // adopt the server's scalar fields (status/edited/deleted/…).
      byId.set(m.id, { ...m, text: prev.text, encrypted: false });
    } else {
      byId.set(m.id, m);
    }
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

function mergeConversations(
  existing: ChatConversation[],
  incoming: ChatConversation[]
): ChatConversation[] {
  const existingMap = new Map(existing.map(c => [c.id, c]));

  const merged = incoming.map(inc => {
    const prev = existingMap.get(inc.id);
    if (!prev) return inc;
    return { ...inc, messages: mergeMessageLists(prev.messages, inc.messages) };
  });

  const incomingIds = new Set(incoming.map(c => c.id));
  for (const prev of existing) {
    if (!incomingIds.has(prev.id)) merged.push(prev);
  }

  return merged;
}
