"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type Listener = (event: string, payload: unknown) => void;

interface RealtimeContextValue {
  isConnected: boolean;
  subscribe: (listener: Listener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  isConnected: false,
  subscribe: () => () => {},
});

/**
 * One authenticated WebSocket connection per browser tab, shared by every
 * consumer via useRealtimeEvents() below (docs/websocket-architecture-comparison.md
 * §12 Phase 5 — consolidating what used to be two independent connections,
 * one opened by useChat.ts and one by the notification bell in
 * app/(main)/layout.tsx). Mounted once, wrapping app/(main)/layout.tsx's
 * content — above both consumers — so client-side navigation between pages
 * inside that layout (e.g. feed -> messages -> profile) never tears the
 * socket down. Only unmounting this Provider itself (leaving the member
 * shell entirely) does.
 *
 * No-op entirely unless NEXT_PUBLIC_REALTIME_ENABLED is "true" — until then
 * isConnected stays false for every consumer and their existing HTTP
 * polling fallback is the only thing that runs, exactly as before this
 * connection was shared.
 */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const [isConnected, setIsConnected] = useState(false);
  // Listeners live in a ref, not state: adding/removing one must never
  // re-run the connection effect below or touch the socket.
  const listenersRef = useRef<Set<Listener>>(new Set());

  const dispatch = useCallback((event: string, payload: unknown) => {
    for (const listener of listenersRef.current) listener(event, payload);
  }, []);

  const subscribe = useCallback((listener: Listener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_REALTIME_ENABLED !== "true") return;

    let ws: WebSocket | null = null;
    let stopped = false;
    let reconnectAttempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    async function connect() {
      if (stopped) return;

      let token: string;
      try {
        const res = await fetch("/api/realtime/token", { method: "POST" });
        if (!res.ok) throw new Error(`token endpoint returned ${res.status}`);
        token = (await res.json()).token;
      } catch {
        scheduleReconnect();
        return;
      }
      if (stopped) return;

      const url = process.env.NEXT_PUBLIC_SOCKET_URL || "ws://localhost:3001";
      ws = new WebSocket(url);

      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: "auth", payload: { token } }));
      };

      ws.onmessage = (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === "ack" && msg.event === "auth") {
          reconnectAttempt = 0; // fully connected — reset backoff
          setIsConnected(true);
          // Lets every subscriber trigger its own immediate catch-up poll on
          // (re)connect, instead of waiting for its next scheduled poll tick.
          dispatch("connected", {});
          return;
        }
        if (msg.type === "event" && typeof msg.event === "string") {
          dispatch(msg.event, msg.payload);
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        if (!stopped) scheduleReconnect();
      };
    }

    function scheduleReconnect() {
      if (stopped) return;
      const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempt) + Math.random() * 500;
      reconnectAttempt += 1;
      reconnectTimer = setTimeout(connect, delay);
    }

    connect();

    return () => {
      stopped = true;
      setIsConnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [dispatch]);

  return (
    <RealtimeContext.Provider value={{ isConnected, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
}

/**
 * Drop-in replacement for the old per-consumer useRealtimeSocket(onEvent)
 * hook: identical signature and return shape, but subscribes to the ONE
 * shared connection owned by RealtimeProvider above instead of opening its
 * own. Multiple consumers mounted at once (the notification bell, the chat
 * poller) register multiple listeners, never multiple sockets, and each
 * unsubscribes independently on unmount without affecting the others or the
 * connection itself. Outside a RealtimeProvider (shouldn't happen in this
 * app, but kept safe), the default context value makes this behave exactly
 * like the feature flag being off: isConnected stays false, no throw.
 */
export function useRealtimeEvents(onEvent: Listener): { isConnected: boolean } {
  const { isConnected, subscribe } = useContext(RealtimeContext);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    return subscribe((event, payload) => onEventRef.current(event, payload));
  }, [subscribe]);

  return { isConnected };
}
