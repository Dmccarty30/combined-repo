/**
 * IBEW Tramp Workbook - Service Worker
 * Handles offline caching, push notifications, and background sync.
 */

const CACHE_NAME = "tramp-workbook-v1";
const STATIC_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/locals_data.json",
  "/storm_data.json",
];

// Install: pre-cache essential static assets
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  // Activate immediately
  self.skipWaiting();
});

// Activate: clean up old caches
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      );
    })
  );
  // Take control of all clients immediately
  self.clients.claim();
});

// Fetch: network-first for API, cache-first for static assets
self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== "GET") return;

  // Skip chrome-extension and other non-http(s) requests
  if (!url.protocol.startsWith("http")) return;

  // API requests: network-first with fallback
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(request)
        .then(response => {
          // Cache successful API responses for offline use
          if (response.ok && request.url.includes("/api/trpc/")) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put(request, clone);
            });
          }
          return response;
        })
        .catch(() => {
          // Fallback to cache for offline
          return caches.match(request);
        })
    );
    return;
  }

  // Static assets: cache-first
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) {
        // Return cached version, but also update cache in background
        fetch(request)
          .then(response => {
            if (response.ok) {
              caches.open(CACHE_NAME).then(cache => {
                cache.put(request, response);
              });
            }
          })
          .catch(() => {});
        return cached;
      }

      // Not in cache: fetch from network and cache it
      return fetch(request)
        .then(response => {
          if (response.ok && url.origin === self.location.origin) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put(request, clone);
            });
          }
          return response;
        })
        .catch(() => {
          // If it's a navigation request, return the cached index.html
          if (request.mode === "navigate") {
            return caches.match("/");
          }
          return new Response("Offline", { status: 503 });
        });
    })
  );
});

// Push notification handler
self.addEventListener("push", event => {
  let data = { title: "IBEW Tramp Workbook", body: "New update available" };

  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || "/icons/icon-192x192.png",
    badge: data.badge || "/icons/icon-72x72.png",
    vibrate: [200, 100, 200],
    tag: data.tag || "tramp-workbook-notification",
    renotify: true,
    data: {
      url: data.url || "/",
      ...data,
    },
    actions: data.actions || [
      { action: "open", title: "Open App" },
      { action: "dismiss", title: "Dismiss" },
    ],
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Notification click handler
self.addEventListener("notificationclick", event => {
  event.notification.close();

  const urlToOpen = event.notification.data?.url || "/";

  if (event.action === "dismiss") return;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(clients => {
        // If app is already open, focus it and navigate
        for (const client of clients) {
          if (client.url.includes(self.location.origin)) {
            client.focus();
            client.navigate(urlToOpen);
            return;
          }
        }
        // Otherwise open a new window
        return self.clients.openWindow(urlToOpen);
      })
  );
});

// Background sync for offline actions
self.addEventListener("sync", event => {
  if (event.tag === "sync-watch-list") {
    event.waitUntil(syncWatchList());
  }
});

async function syncWatchList() {
  // Sync any pending watch list changes when back online
  try {
    const cache = await caches.open(CACHE_NAME);
    const pendingActions = await cache.match("pending-watch-actions");
    if (pendingActions) {
      const actions = await pendingActions.json();
      for (const action of actions) {
        await fetch(action.url, {
          method: action.method,
          headers: action.headers,
          body: action.body,
        });
      }
      await cache.delete("pending-watch-actions");
    }
  } catch (e) {
    console.error("[SW] Sync failed:", e);
  }
}
