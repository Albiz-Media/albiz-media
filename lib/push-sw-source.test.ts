import { describe, expect, it, vi } from "vitest";
import vm from "node:vm";
import { buildPushServiceWorker } from "@/lib/push-sw-source";

const CONFIG = {
  apiKey: "key",
  authDomain: "x.firebaseapp.com",
  projectId: "proj",
  storageBucket: "x.appspot.com",
  messagingSenderId: "123",
  appId: "1:123:web:abc",
};

type Listener = (event: Record<string, unknown>) => void;

/** Runs the generated worker in a sandbox that looks enough like a service worker. */
function runWorker(config = CONFIG, appEnv = "dev") {
  const listeners: Record<string, Listener[]> = {};
  const order: string[] = [];
  const showNotification = vi.fn(() => Promise.resolve());
  const self = {
    location: { origin: "http://localhost:3000" },
    registration: { showNotification },
    clients: { claim: vi.fn(), matchAll: vi.fn(() => Promise.resolve([])), openWindow: vi.fn() },
    skipWaiting: vi.fn(),
    addEventListener(type: string, fn: Listener) {
      (listeners[type] ??= []).push(fn);
      order.push(`listen:${type}`);
    },
  };
  const firebase = {
    initializeApp: vi.fn(),
    messaging: vi.fn(() => order.push("firebase.messaging")),
  };
  const sandbox = { self, firebase, importScripts: vi.fn(), console: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } };
  vm.runInNewContext(buildPushServiceWorker(config, appEnv), { ...sandbox, clients: self.clients });
  return { listeners, order, showNotification, firebase, sandbox };
}

function pushEvent(payload: unknown) {
  const waits: Promise<unknown>[] = [];
  const event = {
    data: { json: () => payload },
    stopImmediatePropagation: vi.fn(),
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  };
  return { event, done: () => Promise.all(waits) };
}

async function deliver(listeners: Record<string, Listener[]>, data: Record<string, string>) {
  const e = pushEvent({ data: { title: "T", body: "B", ...data } });
  listeners.push[0](e.event);
  await e.done();
}
function tell(listeners: Record<string, Listener[]>, message: unknown) {
  listeners.message[0]({ data: message, waitUntil: () => {} });
}

describe("push service worker", () => {
  it("shows the notification itself, from the data block the server sends", async () => {
    const { listeners, showNotification } = runWorker();
    const { event, done } = pushEvent({
      fcmMessageId: "m1",
      notification: { title: "Fallback", body: "fallback body" },
      data: { title: "Push Test B", body: "started following you", url: "http://localhost:3000/pushtest.b", icon: "http://localhost:3000/a.png", image: "" },
    });
    listeners.push[0](event);
    await done();

    expect(event.stopImmediatePropagation).toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith("Push Test B", {
      body: "started following you",
      icon: "http://localhost:3000/a.png",
      data: { url: "http://localhost:3000/pushtest.b" },
      tag: "albiz-m1",
    });
  });

  it("falls back to the notification block, then to defaults", async () => {
    const { listeners, showNotification } = runWorker();
    const first = pushEvent({ notification: { title: "Only notification", body: "b", image: "http://i/x.png" } });
    listeners.push[0](first.event);
    await first.done();
    expect(showNotification).toHaveBeenLastCalledWith("Only notification", {
      body: "b", icon: "/favicon.ico", data: { url: "/" }, image: "http://i/x.png",
    });

    const empty = pushEvent(null);
    listeners.push[0](empty.event);
    await empty.done();
    expect(showNotification).toHaveBeenLastCalledWith("New notification", { body: "", icon: "/favicon.ico", data: { url: "/" } });
  });

  it("registers its push handler before Firebase registers its own", () => {
    const { order } = runWorker();
    expect(order.indexOf("listen:push")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("listen:push")).toBeLessThan(order.indexOf("firebase.messaging"));
  });

  it("does not throw on an unreadable push", async () => {
    const { listeners, showNotification } = runWorker();
    const waits: Promise<unknown>[] = [];
    listeners.push[0]({
      data: { json: () => { throw new Error("not json"); } },
      stopImmediatePropagation: vi.fn(),
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    await Promise.all(waits);
    expect(showNotification).toHaveBeenCalledWith("New notification", expect.anything());
  });

  it("has no push handler, and loads no Firebase, when the config is missing", () => {
    const { listeners, firebase } = runWorker({ ...CONFIG, apiKey: undefined as unknown as string });
    expect(listeners.push).toBeUndefined();
    expect(firebase.initializeApp).not.toHaveBeenCalled();
    expect(listeners.fetch).toHaveLength(1);
  });

  describe("environment and recipient guard", () => {
    it("drops a push stamped for another environment", async () => {
      const { listeners, showNotification } = runWorker(CONFIG, "prod");
      await deliver(listeners, { env: "dev" });
      expect(showNotification).not.toHaveBeenCalled();
      await deliver(listeners, { env: "prod" });
      expect(showNotification).toHaveBeenCalledTimes(1);
    });

    it("still shows pushes that carry no environment or recipient (older servers)", async () => {
      const { listeners, showNotification } = runWorker();
      await deliver(listeners, {});
      expect(showNotification).toHaveBeenCalledTimes(1);
    });

    it("shows a push only to the account that is signed in", async () => {
      const { listeners, showNotification } = runWorker();
      tell(listeners, { type: "SESSION", userId: 13 });
      await deliver(listeners, { userId: "14" });
      expect(showNotification).not.toHaveBeenCalled();
      await deliver(listeners, { userId: "13" });
      expect(showNotification).toHaveBeenCalledTimes(1);
    });

    it("shows nothing after sign-out, and again after the next sign-in", async () => {
      const { listeners, showNotification } = runWorker();
      tell(listeners, { type: "SESSION", userId: 13 });
      tell(listeners, { type: "SIGN_OUT" });
      await deliver(listeners, { userId: "13" });
      expect(showNotification).not.toHaveBeenCalled();
      tell(listeners, { type: "SESSION", userId: 13 });
      await deliver(listeners, { userId: "13" });
      expect(showNotification).toHaveBeenCalledTimes(1);
    });
  });
});
