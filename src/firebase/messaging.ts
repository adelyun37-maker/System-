import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  MessagePayload,
  Messaging,
  onMessage,
} from 'firebase/messaging';
import { firebaseApp } from './client';

export const FCM_SW_URL = '/firebase-messaging-sw.js';
export const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

let cachedMessaging: Messaging | null = null;
let cachedSwRegistration: ServiceWorkerRegistration | null = null;

export async function isFcmBrowserSupported(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function detectPushPlatform(): 'web' | 'android' | 'pwa' {
  if (typeof window === 'undefined') return 'web';
  const ua = navigator.userAgent.toLowerCase();
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ua.includes('android') && (ua.includes('wv') || isStandalone)) {
    return 'android';
  }
  if (isStandalone) {
    return 'pwa';
  }
  return 'web';
}

export async function registerFcmServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.register(FCM_SW_URL, {
      scope: FCM_SW_SCOPE,
    });
    cachedSwRegistration = registration;
    return registration;
  } catch (err) {
    console.warn('FCM ServiceWorker registration warning:', err);
    return null;
  }
}

async function getMessagingInstance(): Promise<Messaging | null> {
  const supported = await isFcmBrowserSupported();
  if (!supported) return null;
  if (!cachedMessaging) {
    cachedMessaging = getMessaging(firebaseApp);
  }
  return cachedMessaging;
}

export interface FcmRegistrationResult {
  ok: boolean;
  token?: string;
  permission: NotificationPermission | 'unsupported';
  hasFcmToken: boolean;
  errorCode?: string;
  messageAr: string;
  messageEn: string;
}

export async function requestFcmDeviceToken(
  configuredVapidKey?: string
): Promise<FcmRegistrationResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      permission: 'unsupported',
      hasFcmToken: false,
      errorCode: 'unsupported',
      messageAr: 'المتصفح الحالي لا يدعم واجهة الإشعارات الفورية.',
      messageEn: 'Current browser does not support Notifications API.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      hasFcmToken: false,
      errorCode: 'permission-denied',
      messageAr:
        permission === 'denied'
          ? 'تم حظر إذن الإشعارات في المتصفح. يرجى السماح بالإشعارات من إعدادات الموقع.'
          : 'لم يتم منح إذن الإشعارات.',
      messageEn:
        permission === 'denied'
          ? 'Notification permission is blocked in browser settings. Please allow notifications for this site.'
          : 'Notification permission was not granted.',
    };
  }

  const swReg = await registerFcmServiceWorker();
  const messaging = await getMessagingInstance();
  if (!messaging || !swReg) {
    return {
      ok: true,
      permission,
      hasFcmToken: false,
      errorCode: 'fcm-sdk-fallback',
      messageAr:
        'تم تفعيل إشعارات النظام الفورية عبر المزامنة المباشرة (متصفح هذا الإطار لا يدعم PushManager الكامل، ستصلك التنبيهات فورياً داخل النظام).',
      messageEn:
        'Live alerts enabled via real-time sync (this embedded context lacks PushManager for background Web Push tokens).',
    };
  }

  const envVapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();
  const vapidKey = (configuredVapidKey || envVapidKey).trim();

  try {
    const token = await getToken(messaging, {
      serviceWorkerRegistration: swReg,
      ...(vapidKey ? { vapidKey } : {}),
    });

    if (token) {
      return {
        ok: true,
        token,
        permission,
        hasFcmToken: true,
        messageAr: 'تم ربط الجهاز بخدمة الإشعارات الفورية وتوليد رمز التنبيهات بنجاح.',
        messageEn: 'Device registered with Push Notification Service and token issued.',
      };
    }

    return {
      ok: true,
      permission,
      hasFcmToken: false,
      errorCode: 'no-token',
      messageAr:
        'تم تفعيل إذن الإشعارات الفورية؛ أضف مفتاح Web Push (VAPID Key) من إعدادات النظام للحصول على رمز الخلفية.',
      messageEn:
        'Notification permission granted; add a Web Push VAPID Key in Settings to issue a background push token.',
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn('Push getToken fallback notice:', msg);
    return {
      ok: true,
      permission,
      hasFcmToken: false,
      errorCode: msg.includes('applicationServerKey') || msg.includes('vapid')
        ? 'missing-vapid-key'
        : 'fcm-token-error',
      messageAr:
        msg.includes('applicationServerKey') || msg.includes('vapid')
          ? 'تم تفعيل إشعارات المتصفح الفورية. لتوليد رمز الخلفية أضف مفتاح Web Push (VAPID) في الإعدادات.'
          : `تم تفعيل إشعارات المتصفح الفورية (ملاحظة: ${msg}).`,
      messageEn:
        msg.includes('applicationServerKey') || msg.includes('vapid')
          ? 'Live browser alerts enabled. Add your Web Push VAPID key in Settings for background push tokens.'
          : `Live browser alerts enabled (notice: ${msg}).`,
    };
  }
}

export async function revokeFcmDeviceToken(): Promise<boolean> {
  try {
    const messaging = await getMessagingInstance();
    if (!messaging) return false;
    return await deleteToken(messaging);
  } catch {
    return false;
  }
}

export async function subscribeForegroundFcmMessages(
  onPayload: (payload: MessagePayload) => void
): Promise<() => void> {
  const messaging = await getMessagingInstance();
  if (!messaging) return () => {};
  return onMessage(messaging, onPayload);
}

export async function triggerSystemNotification(params: {
  title: string;
  body: string;
  tag?: string;
  data?: Record<string, string>;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    const swReg = cachedSwRegistration || (await registerFcmServiceWorker());
    if (swReg && typeof swReg.showNotification === 'function') {
      await swReg.showNotification(params.title, {
        body: params.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: params.tag || `ef3-notif-${Date.now()}`,
        dir: 'auto',
        data: params.data || { url: '/' },
      });
      return true;
    }
  } catch {
    // fallback to window.Notification
  }

  try {
    new Notification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
      tag: params.tag || `ef3-notif-${Date.now()}`,
    });
    return true;
  } catch {
    return false;
  }
}
