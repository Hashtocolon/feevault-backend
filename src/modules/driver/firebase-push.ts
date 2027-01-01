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
    type?: string;
  },
): Promise<boolean> {
  const cleanToken = (token || '').trim();
  if (!cleanToken) return false;
  const messaging = getMessaging();
  if (!messaging) return false;

  const isOffer = payload.type === 'TRIP_OFFER';

  try {
    await messaging.send({
      token: cleanToken,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: {
        type: payload.type || 'ALERT',
        category: payload.category || 'ALERTS',
        tripId: payload.tripId || '',
      },
      android: {
        priority: 'high',
        notification: {
          channelId: isOffer ? 'zoopp-trip-offers' : 'zoopp-live-alerts',
          sound: 'default',
          color: '#0284C7',
          priority: isOffer ? 'max' : 'high',
          visibility: 'public',
          ...(isOffer ? { tag: 'active_trip_offer' } : {}),
        },
      },
    });
    return true;
  } catch (err) {
    console.warn('[FCM] Push failed:', (err as Error)?.message);
    return false;
  }
}

function formatHiringLabel(raw?: string | null): string {
  const key = String(raw || '').trim().toLowerCase();
  if (key === 'on_call' || key === 'local_spot_hire' || key === 'point_to_point') {
    return 'Local Spot Hire';
  }
  if (key === 'dedicated' || key === 'dedicated_contract') {
    return 'Dedicated';
  }
  if (key === 'adhoc' || key === 'ad_hoc' || key === 'ad_hoc_3pl' || key === '3pl') {
    return 'Ad-Hoc / 3PL';
  }
  return 'FTL Load';
}

export async function notifyMatchingDriversNewBooking(
  db: any,
  bookingId: string,
): Promise<void> {
  try {
    const bkRes = await db.query(
      `SELECT id, booking_ref, hiring_model::text AS hiring_model, vehicle_class,
              origin_city, destination_city, origin_address, destination_address,
              total_distance_km, target_setpoint_c,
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
    const hiringLabel = formatHiringLabel(bk.hiring_model);
    const pickupText = bk.origin_city || bk.origin_address || 'Pickup';
    const dropText = bk.destination_city || bk.destination_address || 'Drop';
    const distKm = bk.total_distance_km ? `${Math.round(Number(bk.total_distance_km))} km` : '';
    const tempText =
      bk.target_setpoint_c !== null && bk.target_setpoint_c !== undefined
        ? `${Number(bk.target_setpoint_c)}°C`
        : '';
    const meta = [distKm, tempText].filter(Boolean).join(' · ');
    const title = `🚛 New ${hiringLabel} Offer · ₹${earningInr.toLocaleString('en-IN')}`;
    const message = meta
      ? `${meta} | ${pickupText} → ${dropText}`
      : `${pickupText} → ${dropText}`;

    const driversRes = await db.query(
      `SELECT d.user_id, u.fcm_token
       FROM drivers d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN vehicles v ON v.id = d.assigned_vehicle_id
       WHERE UPPER(COALESCE(d.duty_status, '')) = 'ONLINE'
         AND d.is_active IS DISTINCT FROM FALSE
         AND ($1::text IS NULL OR v.vehicle_class IS NULL OR LOWER(v.vehicle_class) = LOWER($1))
         AND NOT EXISTS (
           SELECT 1 FROM trips t
           WHERE t.driver_user_id = d.user_id
             AND UPPER(COALESCE(t.status, '')) NOT IN (
               'DELIVERED', 'COMPLETED', 'CANCELLED', 'SETTLED',
               'DECLINED', 'OFFER_DECLINED', 'EXPIRED'
             )
         )`,
      [bk.vehicle_class || null],
    );

    for (const row of driversRes.rows) {
      const dedupeKey = `trip_offer:${bk.id}:${row.user_id}`;
      await db
        .query(
          `INSERT INTO driver_notifications (user_id, category, title, message, trip_id, dedupe_key)
           SELECT $1, 'TRIPS', $2, $3, $4, $5
           WHERE NOT EXISTS (
             SELECT 1 FROM driver_notifications
             WHERE user_id = $1 AND dedupe_key = $5
           )`,
          [row.user_id, title, message, bk.booking_ref || bk.id, dedupeKey],
        )
        .catch(() => {});

      if (row.fcm_token) {
        sendDriverFcmPush(row.fcm_token, {
          type: 'TRIP_OFFER',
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
