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

export async function notifyMatchingDriversNewBooking(
  db: any,
  bookingId: string,
): Promise<void> {
  try {
    const bkRes = await db.query(
      `SELECT id, booking_ref, vehicle_class, origin_city, destination_city,
              fare_base_minor, fare_total_minor
       FROM bookings
       WHERE id = $1
       LIMIT 1`,
      [bookingId],
    );
    const bk = bkRes.rows[0];
    if (!bk) return;

    const earningInr = Math.round(
      Number(bk.fare_base_minor || bk.fare_total_minor || 0) / 100,
    );
    const title = 'New Trip Offer';
    const message = `New load: ${bk.origin_city || 'Pickup'} → ${bk.destination_city || 'Drop'} · ₹${earningInr.toLocaleString('en-IN')}`;
    const dedupeKey = `NEW_OFFER_${bk.id}`;

    const driversRes = await db.query(
      `SELECT d.user_id, u.fcm_token
       FROM drivers d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN vehicles v ON v.id = d.assigned_vehicle_id
       WHERE UPPER(COALESCE(d.duty_status, '')) = 'ONLINE'
         AND d.is_active IS DISTINCT FROM FALSE
         AND ($1::text IS NULL OR v.vehicle_class IS NULL OR LOWER(v.vehicle_class) = LOWER($1))`,
      [bk.vehicle_class || null],
    );

    for (const row of driversRes.rows) {
      const ins = await db
        .query(
          `INSERT INTO driver_notifications (user_id, category, title, message, trip_id, dedupe_key)
           VALUES ($1, 'TRIPS', $2, $3, $4, $5)
           ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
           RETURNING id`,
          [row.user_id, title, message, bk.booking_ref, dedupeKey],
        )
        .catch(() => ({ rowCount: 0 }));

      if ((ins?.rowCount ?? 0) > 0 && row.fcm_token) {
        sendDriverFcmPush(row.fcm_token, {
          title,
          body: message,
          category: 'TRIPS',
          tripId: bk.booking_ref,
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[FCM] notifyMatchingDriversNewBooking error:', (err as Error)?.message);
  }
}
