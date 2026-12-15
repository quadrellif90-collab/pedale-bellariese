/* Service worker Pedale Bellariese: notifiche push web + apertura link. */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Nessuna cache di pagine o dati riservati: il service worker serve solo per push e apertura link.
self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "Pedale Bellariese", body: event.data ? event.data.text() : "" };
  }
  const notification = payload.notification || {};
  const title = notification.title || payload.title || "Pedale Bellariese";
  const body = notification.body || payload.body || "";
  const url = payload.url || (payload.data && payload.data.url) || "/area/comunicazioni";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/apple-touch-icon.png",
      badge: "/favicon.png",
      data: { url },
      tag: payload.tag || "pedale-bellariese",
      renotify: false,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/area/comunicazioni";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          if ("navigate" in client) client.navigate(targetUrl).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
