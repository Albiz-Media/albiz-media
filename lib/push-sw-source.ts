/**
 * Source of the web push service worker, served at /api/push-sw.
 *
 * Kept out of the route file so it can be tested: a Next route may only export
 * HTTP handlers.
 *
 * The worker owns every push (same approach as RightPitch). Firebase's own push
 * handler decides by window visibility and sends the message to the page when a
 * tab is open, so a notification then depends on page code. Ours is registered
 * first, stops Firebase's handler, and always shows the OS notification.
 * `firebase.messaging()` stays only for the SDK's subscription upkeep.
 */

export type FirebaseWebConfig = {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
};

export function hasFirebaseConfig(config: FirebaseWebConfig): boolean {
  return Boolean(config.apiKey && config.messagingSenderId && config.appId);
}

const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.12.0";

export function buildPushServiceWorker(config: FirebaseWebConfig): string {
  // Only inject the Firebase block when config is actually present so the SW
  // never enters a broken state (which would intercept all page fetches and
  // make them throw TypeError: Failed to fetch).
  const firebaseBlock = hasFirebaseConfig(config)
    ? `
// Registered BEFORE firebase.messaging(): listeners run in registration order and
// stopping propagation keeps the SDK's own push handler from ever seeing a push.
self.addEventListener('push', function(event) {
  event.stopImmediatePropagation();
  var raw = null;
  try {
    raw = event.data ? event.data.json() : null;
  } catch (err) {
    console.warn('[push-sw] Unreadable push:', err);
  }
  console.log('[push-sw] push received', raw);
  event.waitUntil(
    showPush(raw).catch(function(err) {
      console.error('[push-sw] Failed to show push:', err);
    })
  );
});

function showPush(raw) {
  var data = (raw && raw.data) || {};
  var note = (raw && raw.notification) || {};
  var title = data.title || note.title || 'New notification';
  var options = {
    body: data.body || note.body || '',
    icon: data.icon || note.icon || '/favicon.ico',
    data: { url: data.url || '/' }
  };
  var image = data.image || note.image;
  if (image) options.image = image;
  // A redelivery of the same message replaces the card instead of stacking a second one.
  if (raw && raw.fcmMessageId) options.tag = 'albiz-' + raw.fcmMessageId;
  return self.registration.showNotification(title, options);
}

importScripts('${FIREBASE_SDK}/firebase-app-compat.js');
importScripts('${FIREBASE_SDK}/firebase-messaging-compat.js');

try {
  firebase.initializeApp(${JSON.stringify(config)});
  firebase.messaging();
  console.log('[push-sw] Loaded for Firebase project:', ${JSON.stringify(config.projectId ?? "")});
} catch (e) {
  // Firebase init failed — push notifications won't work but the SW stays healthy.
  console.error('[push-sw] Firebase init failed:', e);
}

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  var urlToOpen = (event.notification.data && event.notification.data.url)
    ? event.notification.data.url
    : '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(windowClients) {
      for (var i = 0; i < windowClients.length; i++) {
        var client = windowClients[i];
        if (client.url.indexOf(urlToOpen) !== -1 && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(urlToOpen);
    })
  );
});
`
    : `
// Firebase config missing — SW active but push notifications disabled.
`;

  return `
// Take control immediately so there is never a gap where an old broken SW
// is still intercepting fetches while the new one is waiting.
self.addEventListener('install', function() { self.skipWaiting(); });
self.addEventListener('activate', function(event) {
  event.waitUntil(self.clients.claim());
});

// Passthrough fetch handler — must be registered BEFORE Firebase Messaging
// sets up its own handler so it wins the race and never swallows page requests.
self.addEventListener('fetch', function(event) {
  var req = event.request;
  // Only intercept same-origin or firebase push endpoints; everything else
  // falls through to the network without going through Firebase.
  var url = req.url;
  var isSameOrigin = url.startsWith(self.location.origin);
  var isPushEndpoint = url.includes('fcm.googleapis.com') ||
                       url.includes('fcmregistrations.googleapis.com') ||
                       url.includes('firebase.googleapis.com');
  if (!isSameOrigin && !isPushEndpoint) {
    // Cross-origin non-Firebase request — let the browser handle it directly.
    return;
  }
  event.respondWith(
    fetch(req).catch(function() {
      // Network failure — return an empty 503 so the page gets a real HTTP
      // response rather than a TypeError that looks like "Failed to fetch".
      return new Response(null, { status: 503, statusText: 'Service Unavailable' });
    })
  );
});
${firebaseBlock}`;
}
