import * as admin from 'firebase-admin';

let initialized = false;
let initAttempted = false;

function getMessaging(): admin.messaging.Messaging | null {
  if (!initAttempted) {
    initAttempted = true;
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw || !raw.trim()) {
      return null;
    }
    try {
      const creds = JSON.parse(raw);
      if (admin.apps.length === 0) {
        admin.initializeApp({
          credential: admin.credential.cert(creds),
        });
      }
      initialized = true;
    } catch (err) {
      console.warn('[FCM] Failed to initialize firebase-admin:', (err as Error)?.message);
      return null;
    }
  }
  return initialized ? admin.messaging() : null;
}

export async function sendDriverFcmPush(
  token: string,
  payload: {
    title: string;
    body: string;
    category?: string;
    tripId?: string | null;
  },
): Promise<boolean> {
  const cleanToken = (token || '').trim();
  if (!cleanToken) return false;
  const messaging = getMessaging();
  if (!messaging) return false;

  try {
    await messaging.send({
      token: cleanToken,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: {
        category: payload.category || 'ALERTS',
        tripId: payload.tripId || '',
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'zoopp-live-alerts',
          sound: 'default',
        },
      },
    });
    return true;
  } catch (err) {
    console.warn('[FCM] Push failed:', (err as Error)?.message);
    return false;
  }
}
