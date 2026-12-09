/* eslint-disable no-restricted-globals */
/* global firebase */
// Dedicated Service Worker for Firebase Cloud Messaging (FCM) Web Push
// Isolated under /firebase-cloud-messaging-push-scope so it operates alongside Workbox PWA SW without scope conflict.

const FIREBASE_WEB_CONFIG = {
  apiKey: 'AIzaSyB2K5i-hUAoxAE7CauAwD3C38Lr16Hwvlc',
  authDomain: 'eminent-carver-x2bjt.firebaseapp.com',
  projectId: 'eminent-carver-x2bjt',
  storageBucket: 'eminent-carver-x2bjt.firebasestorage.app',
  messagingSenderId: '109831550144',
  appId: '1:109831550144:web:f580d52fbeda49ef80e925',
};

let compatInitialized = false;
try {
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
  if (typeof firebase !== 'undefined' && firebase.apps) {
    if (!firebase.apps.length) {
      firebase.initializeApp(FIREBASE_WEB_CONFIG);
    }
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const notif = (payload && payload.notification) || {};
      const data = (payload && payload.data) || {};
      const title = notif.title || data.titleAr || data.title || 'قوات الطوارئ — الفرقة الثالثة | HRMS';
      const body =
        notif.body ||
        data.bodyAr ||
        data.body ||
        'لديك إشعار جديد في منظومة الموارد البشرية.';
      const tag = data.notifId || data.tag || `ef3-fcm-${Date.now()}`;

      return self.registration.showNotification(title, {
        body,
        icon: notif.icon || '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        dir: 'auto',
        renotify: true,
        data: {
          url: (payload.fcmOptions && payload.fcmOptions.link) || data.url || '/',
          category: data.category || 'system',
          entityId: data.entityId || '',
        },
      });
    });
    compatInitialized = true;
  }
} catch {
  compatInitialized = false;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (compatInitialized) return;

  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { notification: { body: event.data.text() } };
    }
  }

  const notif = payload.notification || {};
  const data = payload.data || {};

  const title = notif.title || data.titleAr || data.title || 'قوات الطوارئ — الفرقة الثالثة | HRMS';
  const body =
    notif.body ||
    data.bodyAr ||
    data.body ||
    'لديك إشعار جديد في منظومة الموارد البشرية.';
  const icon = notif.icon || '/pwa-192x192.png';
  const badge = '/pwa-192x192.png';
  const tag = data.notifId || data.tag || `ef3-fcm-${Date.now()}`;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      tag,
      dir: 'auto',
      renotify: true,
      data: {
        url: (payload.fcmOptions && payload.fcmOptions.link) || data.url || '/',
        category: data.category || 'system',
        entityId: data.entityId || '',
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
