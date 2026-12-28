import {
  Injectable,
  Inject,
  forwardRef,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { RtcTokenBuilder, RtcRole } from 'agora-token';
import { PhonePeService } from '../bookings/phonepe.service';
import { TripChatGateway } from './trip-chat.gateway';
import {
  interval,
  from,
  startWith,
  concatMap,
  takeWhile,
} from 'rxjs';
import { DatabaseService } from '../../database/database.service';
import { notifyMatchingDriversNewBooking } from '../driver/firebase-push';
import * as crypto from 'crypto';

const WAVE_SECONDS = 120;
const OPS_PHONE = '+91 1800 266 3768';

const maskPhone = (p?: string | null) =>
  p && p.length >= 10 ? `${p.slice(0, 3)} ${p.slice(3, 5)}XXX XX${p.slice(-3)}` : null;

const formatInr = (minor: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(minor / 100);

@Injectable()
export class DispatchService {
  constructor(
    private readonly db: DatabaseService,
    @Inject(forwardRef(() => PhonePeService))
    private readonly phonePeService: PhonePeService,
    private readonly tripChatGateway: TripChatGateway,
  ) { }

  // only the owner of the booking can read or change it
  private async own(bookingId: string, userId: string) {
    const r = await this.db.query(
      `SELECT b.* FROM bookings b
       JOIN customer_profiles c ON c.id = b.customer_id
       WHERE b.id = $1 AND c.user_id = $2`,
      [bookingId, userId],
    );
    if (!r.rows.length) throw new NotFoundException('Booking not found');
    return r.rows[0];
  }

  // call this from the payment-confirmed code, only when draft -> searching updated a row
  async startDispatch(bookingId: string) {
    console.log('startDispatch called for', bookingId);
    const b = (await this.db.query(
      `SELECT booking_ref, hiring_model, vehicle_class, sla_min_temp_c, sla_max_temp_c,
              origin_address, destination_address, fare_total_minor, target_setpoint_c
       FROM bookings WHERE id = $1`,
      [bookingId],
    )).rows[0];
    if (!b) return;

    const isLocalSpotHire = String(b.hiring_model || 'on_call').toLowerCase() === 'on_call';

    // Select ONE best eligible online driver (exact truck class + temp capability; no 3PL for Local Spot Hire)
    const driverRes = await this.db.query(
      `SELECT d.id AS driver_id, d.user_id AS driver_user_id, v.id AS vehicle_id, v.fleet_id
       FROM drivers d
       JOIN vehicles v ON v.id = d.assigned_vehicle_id
       WHERE d.is_active = true
         AND UPPER(COALESCE(d.duty_status, '')) = 'ONLINE'
         AND v.is_active = true
         AND ($4::boolean = false OR COALESCE(UPPER(d.partner_role), '') <> 'AGGREGATOR')
         AND v.vehicle_class = $1
         AND v.min_temp_c <= $2
         AND v.max_temp_c >= $3
         AND NOT EXISTS (
           SELECT 1 FROM driver_dispatch_offers o
           WHERE o.driver_user_id = d.user_id
             AND o.status = 'OFFERED'
             AND o.expires_at > NOW()
         )
       ORDER BY COALESCE(v.needs_washout, false) ASC,
                COALESCE(d.average_rating, 5) DESC,
                d.created_at ASC
       LIMIT 1`,
      [b.vehicle_class, b.sla_min_temp_c, b.sla_max_temp_c, isLocalSpotHire],
    );

    const targetDriver = driverRes.rows[0] || null;
    const eligible = targetDriver ? 1 : 0;

    await this.db.query(
      `INSERT INTO booking_dispatch_waves
         (booking_id, booking_ref, current_wave, wave_started_at, wave_expires_at,
          wave_timeout_seconds, eligible_drivers_count, status)
       SELECT $1, $2, 1, NOW(), NOW() + ($3 || ' seconds')::interval, $3::int, $4, 'active'
       WHERE NOT EXISTS (SELECT 1 FROM booking_dispatch_waves WHERE booking_id = $1)`,
      [bookingId, b.booking_ref, WAVE_SECONDS, eligible],
    );

    if (targetDriver) {
      notifyMatchingDriversNewBooking(this.db, bookingId).catch(() => {});
      const fareInr = Math.round(Number(b.fare_total_minor || 0) / 100);
      await this.db.query(
        `INSERT INTO driver_dispatch_offers
           (id, trip_id, trip_ref, booking_id, booking_ref, driver_id, driver_user_id, user_id,
            vehicle_id, fleet_id, status, offer_status, wave_number, expires_in_seconds,
            offer_expires_at, expires_at, fare_inr, offer_amount_inr, reefer_temp_setpoint,
            pickup_address, drop_address, created_at, updated_at)
         SELECT gen_random_uuid(), $1, $2, $1::uuid, $2, $3::uuid, $4::uuid, $4::uuid,
                $5::uuid, $6::uuid, 'OFFERED', 'OFFERED', 1, $7::int,
                NOW() + ($7 || ' seconds')::interval, NOW() + ($7 || ' seconds')::interval,
                $8, $8, $9, $10, $11, NOW(), NOW()
         WHERE NOT EXISTS (
           SELECT 1 FROM driver_dispatch_offers
           WHERE booking_id = $1::uuid AND status IN ('OFFERED', 'ACCEPTED')
         )`,
        [
          bookingId,
          b.booking_ref,
          targetDriver.driver_id,
          targetDriver.driver_user_id,
          targetDriver.vehicle_id,
          targetDriver.fleet_id || null,
          WAVE_SECONDS,
          fareInr,
          b.target_setpoint_c ?? null,
          b.origin_address || null,
          b.destination_address || null,
        ],
      );
    }
  }

  async status(bookingId: string, userId: string) {
    const b = await this.own(bookingId, userId);

    if (['draft', 'searching', 'escalated_to_ops'].includes(b.status)) {
      const w = (await this.db.query(
        `SELECT current_wave, eligible_drivers_count,
                GREATEST(0, CEIL(EXTRACT(EPOCH FROM (wave_expires_at - NOW()))))::int AS remaining
         FROM booking_dispatch_waves WHERE booking_id = $1
         ORDER BY created_at DESC LIMIT 1`,
        [bookingId],
      )).rows[0];
      const remaining = w?.remaining ?? 0;
      return {
        bookingId,
        status: b.status,
        paymentStatus: b.payment_status,
        currentWave: w?.current_wave ?? null,
        timeRemainingSeconds: remaining,
        eligibleDriversCount: w?.eligible_drivers_count ?? 0,
        assignedDriver: null,
        canCancel: true,
        canEscalate: b.status === 'searching' && remaining === 0,
      };
    }

    if (b.status === 'cancelled' || b.status === 'failed_delivery') {
      return { bookingId, status: b.status, assignedDriver: null };
    }

    const d = (await this.db.query(
      `SELECT d.full_name, d.mobile_number, d.avatar_url, d.hygiene_grade::text AS hygiene,
              d.average_rating, d.trips_completed, v.registration_number, v.vehicle_class
       FROM drivers d, vehicles v
       WHERE d.id = $1 AND v.id = $2`,
      [b.assigned_driver_id, b.assigned_vehicle_id],
    )).rows[0];
    const t = (await this.db.query(
      `SELECT chamber_temp_c FROM telematics_snapshots
       WHERE booking_id = $1 ORDER BY recorded_at DESC LIMIT 1`,
      [bookingId],
    )).rows[0];

    return {
      bookingId,
      status: b.status,
      assignedDriver: d && {
        name: d.full_name,
        phoneMasked: maskPhone(d.mobile_number),
        photoUrl: d.avatar_url,
        vehicleNumber: d.registration_number,
        vehicleClass: d.vehicle_class,
        hygieneGrade: d.hygiene?.replace('grade_', '').toUpperCase(),
        rating: d.average_rating == null ? null : Number(d.average_rating),
        tripsCompleted: d.trips_completed,
      },
      preCooling: {
        status: b.is_precooling_passed ? 'completed' : 'in_progress',
        currentTempC: t ? Number(t.chamber_temp_c) : null,
        targetTempC: Number(b.target_setpoint_c),
        etaMinutes: null,
      },
      nextScreen: 'confirmation',
    };
  }

  async cancel(bookingId: string, userId: string, reason?: string) {
    const b = await this.own(bookingId, userId);

    // one atomic update, allowed only before a driver is assigned
    const u = await this.db.query(
      `UPDATE bookings
       SET status = 'cancelled', cancelled_at = NOW(), cancel_reason = $2,
           cancellation_fee_minor = 0, updated_at = NOW()
       WHERE id = $1 AND status IN ('draft', 'searching', 'escalated_to_ops')
       RETURNING fare_total_minor, payment_status`,
      [bookingId, reason ?? 'customer_cancelled'],
    );
    if (!u.rows.length) {
      throw new ConflictException({
        code: 'CANCEL_NOT_ALLOWED',
        message: b.status === 'cancelled'
          ? 'This booking is already cancelled.'
          : 'A driver is already assigned. Please contact support to cancel.',
      });
    }

    await this.db.query(`UPDATE booking_dispatch_waves SET status = 'expired' WHERE booking_id = $1 AND status = 'active'`, [bookingId]);
    await this.db.query(`UPDATE driver_dispatch_offers SET status = 'cancelled' WHERE booking_id = $1 AND status = 'pending'`, [bookingId]);

    const paid = u.rows[0].payment_status === 'paid';
    const refundMinor = paid ? Number(u.rows[0].fare_total_minor) : 0;
    let refundStatus = paid ? 'refund_initiated' : 'not_applicable';
    if (paid) {
      await this.db.query(
        `UPDATE bookings SET refund_status = 'refund_initiated', refund_amount_minor = $2 WHERE id = $1`,
        [bookingId, refundMinor],
      );
      if (b.merchant_transaction_id) {
        const base = process.env.PUBLIC_BASE_URL || 'https://zoopp-backend.onrender.com';
        try {
          const refundRes = await this.phonePeService.initiateRefund({
            merchantTransactionId: `RFD_${b.booking_ref.replace(/[^A-Za-z0-9]/g, '')}_${Date.now()}`,
            originalTransactionId: b.merchant_transaction_id,
            merchantUserId: userId,
            amountMinor: refundMinor,
            callbackUrl: `${base}/api/v1/bookings/payment/callback`,
          });
          console.log('PhonePe refund response:', JSON.stringify(refundRes));
          refundStatus = 'refunded';
          await this.db.query(`UPDATE bookings SET refund_status = 'refunded' WHERE id = $1`, [bookingId]);
        } catch (err) {
          console.error('PhonePe refund failed:', err);
          refundStatus = 'refund_failed';
          await this.db.query(`UPDATE bookings SET refund_status = 'refund_failed' WHERE id = $1`, [bookingId]);
        }
      }
    }

    return {
      bookingId,
      status: 'cancelled',
      cancellationFeeMinor: 0,
      refundAmountMinor: refundMinor,
      refundAmountFormatted: formatInr(refundMinor),
      refundStatus,
      message: paid
        ? 'Booking cancelled with zero fee. Your refund has been started and reaches your account in a few working days.'
        : 'Booking cancelled. No payment was taken.',
    };
  }

  async escalate(bookingId: string, userId: string, notes?: string) {
    await this.own(bookingId, userId);
    const u = await this.db.query(
      `UPDATE bookings
       SET status = 'escalated_to_ops', escalated_at = NOW(), escalation_notes = $2, updated_at = NOW()
       WHERE id = $1 AND status = 'searching' AND payment_status = 'paid'
       RETURNING id`,
      [bookingId, notes ?? null],
    );
    if (!u.rows.length) {
      throw new ConflictException({
        code: 'ESCALATE_NOT_ALLOWED',
        message: 'Only a paid booking that is still searching can go to the Ops Desk.',
      });
    }
    return {
      bookingId,
      status: 'escalated_to_ops',
      queuePriority: 'high',
      opsDeskContact: OPS_PHONE,
      message: 'Booking forwarded to the 24/7 Ops Desk. A fleet coordinator will assign a reefer within 15 minutes.',
    };
  }

  async retryDispatch(bookingId: string, userId: string) {
    const b = await this.own(bookingId, userId);
    if (b.status !== 'searching' || b.payment_status !== 'paid') {
      throw new ConflictException({
        code: 'RETRY_NOT_ALLOWED',
        message: 'Only a paid booking that is still searching can retry dispatch.',
      });
    }

    // Expire any timed-out active offer for this booking before offering to the next driver
    await this.db.query(
      `UPDATE driver_dispatch_offers
       SET status = 'EXPIRED', offer_status = 'EXPIRED', updated_at = NOW()
       WHERE booking_id = $1::uuid AND status = 'OFFERED'`,
      [bookingId],
    );

    const waveRes = await this.db.query(
      `SELECT COALESCE(MAX(current_wave), 1)::int AS max_wave FROM booking_dispatch_waves WHERE booking_id = $1`,
      [bookingId],
    );
    const nextWave = Number(waveRes.rows[0]?.max_wave || 1) + 1;

    // Pick ONE next eligible online driver who was not already offered this booking
    const driverRes = await this.db.query(
      `SELECT d.id AS driver_id, d.user_id AS driver_user_id, v.id AS vehicle_id, v.fleet_id
       FROM drivers d
       JOIN vehicles v ON v.id = d.assigned_vehicle_id
       WHERE d.is_active = true
         AND UPPER(COALESCE(d.duty_status, '')) = 'ONLINE'
         AND v.is_active = true
         AND v.vehicle_class = $1
         AND v.min_temp_c <= $2
         AND v.max_temp_c >= $3
         AND NOT EXISTS (
           SELECT 1 FROM driver_dispatch_offers prev
           WHERE prev.booking_id = $4::uuid
             AND prev.driver_user_id = d.user_id
             AND UPPER(COALESCE(prev.status, '')) = 'DECLINED'
         )
         AND NOT EXISTS (
           SELECT 1 FROM driver_dispatch_offers active_o
           WHERE active_o.driver_user_id = d.user_id
             AND active_o.status = 'OFFERED'
             AND active_o.expires_at > NOW()
         )
       ORDER BY COALESCE(v.needs_washout, false) ASC,
                COALESCE(d.average_rating, 5) DESC,
                d.created_at ASC
       LIMIT 1`,
      [b.vehicle_class, b.sla_min_temp_c, b.sla_max_temp_c, bookingId],
    );

    const targetDriver = driverRes.rows[0] || null;
    const eligible = targetDriver ? 1 : 0;

    await this.db.query(
      `UPDATE bookings SET updated_at = NOW() WHERE id = $1`,
      [bookingId],
    );

    if (targetDriver) {
      notifyMatchingDriversNewBooking(this.db, bookingId).catch(() => {});
    }

    await this.db.query(
      `UPDATE booking_dispatch_waves
       SET status = 'expired'
       WHERE booking_id = $1 AND status = 'active'`,
      [bookingId],
    );

    await this.db.query(
      `INSERT INTO booking_dispatch_waves
         (booking_id, booking_ref, current_wave, wave_started_at, wave_expires_at,
          wave_timeout_seconds, eligible_drivers_count, status)
       VALUES ($1, $2, $3, NOW(), NOW() + ($4 || ' seconds')::interval, $4::int, $5, 'active')`,
      [bookingId, b.booking_ref, nextWave, WAVE_SECONDS, eligible],
    );

    if (targetDriver) {
      notifyMatchingDriversNewBooking(this.db, bookingId).catch(() => {});
      const fareInr = Math.round(Number(b.fare_total_minor || 0) / 100);
      await this.db.query(
        `INSERT INTO driver_dispatch_offers
           (id, trip_id, trip_ref, booking_id, booking_ref, driver_id, driver_user_id, user_id,
            vehicle_id, fleet_id, status, offer_status, wave_number, expires_in_seconds,
            offer_expires_at, expires_at, fare_inr, offer_amount_inr, reefer_temp_setpoint,
            pickup_address, drop_address, created_at, updated_at)
         VALUES
           (gen_random_uuid(), $1, $2, $1::uuid, $2, $3::uuid, $4::uuid, $4::uuid,
            $5::uuid, $6::uuid, 'OFFERED', 'OFFERED', $7::int, $8::int,
            NOW() + ($8 || ' seconds')::interval, NOW() + ($8 || ' seconds')::interval,
            $9, $9, $10, $11, $12, NOW(), NOW())`,
        [
          bookingId,
          b.booking_ref,
          targetDriver.driver_id,
          targetDriver.driver_user_id,
          targetDriver.vehicle_id,
          targetDriver.fleet_id || null,
          nextWave,
          WAVE_SECONDS,
          fareInr,
          b.target_setpoint_c ?? null,
          b.origin_address || null,
          b.destination_address || null,
        ],
      );
    }

    return {
      bookingId,
      status: 'searching',
      currentWave: nextWave,
      timeRemainingSeconds: WAVE_SECONDS,
      eligibleDriversCount: eligible,
      canEscalate: false,
    };
  }

  async getBookingConfirmation(bookingId: string, userId: string) {
    if (!bookingId) {
      throw new BadRequestException('A valid booking ID is required.');
    }

    const confRes = await this.db.query(
      `SELECT
         b.id,
         b.booking_ref,
         b.lr_number,
         b.status,
         b.target_setpoint_c,
         b.is_precooling_passed,
         b.precooling_verified_temp_c,
         d.full_name AS driver_name,
         d.avatar_url,
         d.hygiene_grade,
         d.average_rating,
         d.trips_completed,
         v.registration_number,
         v.vehicle_class,
         vc.class_name AS vehicle_class_name,
         ts.chamber_temp_c
       FROM bookings b
       JOIN customer_profiles cp ON cp.id = b.customer_id
       LEFT JOIN drivers d ON d.id = b.assigned_driver_id
       LEFT JOIN vehicles v ON v.id = b.assigned_vehicle_id
       LEFT JOIN admin_vehicle_classes vc ON vc.id = v.vehicle_class
       LEFT JOIN LATERAL (
         SELECT chamber_temp_c
         FROM telematics_snapshots
         WHERE booking_id = b.id
         ORDER BY recorded_at DESC
         LIMIT 1
       ) ts ON TRUE
       WHERE b.id::text = $1 AND cp.user_id = $2`,
      [bookingId, userId],
    );

    if (!confRes.rows.length) {
      throw new NotFoundException('Booking not found for this customer.');
    }

    const row = confRes.rows[0];
    if (['cancelled', 'failed_delivery'].includes(row.status)) {
      throw new ConflictException({
        code: 'BOOKING_CANCELLED',
        message: 'This booking has been cancelled.',
      });
    }
    if (['draft', 'searching', 'escalated_to_ops'].includes(row.status) || !row.driver_name) {
      throw new ConflictException({
        code: 'NOT_ASSIGNED_YET',
        message: 'A driver has not been assigned to this booking yet.',
      });
    }

    return {
      bookingId: row.id,
      bookingNumber: row.booking_ref,
      lrNumber: row.lr_number,
      status: row.status,
      pickupEtaMinutes: null,
      driver: {
        name: row.driver_name,
        photoUrl: row.avatar_url,
        vehicleNumber: row.registration_number ?? null,
        vehicleClass: row.vehicle_class_name ?? row.vehicle_class ?? null,
        hygieneGrade: row.hygiene_grade ? String(row.hygiene_grade).replace('grade_', '').toUpperCase() : null,
        rating: row.average_rating != null ? Number(row.average_rating) : 4.8,
        completedTripsCount: row.trips_completed != null ? Number(row.trips_completed) : 0,
      },
      preCooling: {
        status: row.is_precooling_passed ? 'passed' : 'in_progress',
        currentTempC: row.chamber_temp_c != null ? Number(row.chamber_temp_c) : null,
        targetTempC: row.target_setpoint_c != null ? Number(row.target_setpoint_c) : null,
        etaMinutes: null,
        chamberStatus: row.is_precooling_passed ? 'ready_for_loading' : 'loading_locked_until_target_met',
      },
    };
  }

  private async resolveBooking(bookingId: string, userId: string) {
    const res = await this.db.query(
      `SELECT b.*, d.user_id AS driver_user_id
       FROM bookings b
       INNER JOIN customer_profiles cp ON cp.id = b.customer_id
       LEFT JOIN drivers d ON d.id = b.assigned_driver_id
       WHERE b.id::text = $1 AND cp.user_id::text = $2
       LIMIT 1`,
      [bookingId, userId],
    );
    return res.rows[0] || null;
  }

  async generateAgoraToken(bookingId: string, userId: string) {
    const booking = await this.resolveBooking(bookingId, userId);
    if (!booking) {
      throw new NotFoundException('Booking not found for this customer.');
    }
    if (
      ['draft', 'searching', 'escalated_to_ops', 'cancelled', 'failed_delivery'].includes(booking.status) ||
      !booking.assigned_driver_id
    ) {
      throw new ConflictException({
        code: 'NOT_ASSIGNED_YET',
        message: 'A driver is not assigned to this booking yet.',
      });
    }

    const channelName = (
      'call_trip_' + String(booking.booking_ref || bookingId).replace(/[^a-zA-Z0-9]/g, '')
    ).slice(0, 64);

    const getAgoraUid = (id: string) => {
      const hash = crypto.createHash('sha256').update(String(id)).digest();
      return (hash.readUInt32BE(0) % 2147483647) || 1;
    };

    const uid = getAgoraUid(userId);
    const peerUid = getAgoraUid(booking.driver_user_id || booking.assigned_driver_id);

    const appId = process.env.AGORA_APP_ID || '';
    const appCertificate = process.env.AGORA_APP_CERTIFICATE || '';
    const expiresInSeconds = 3600;

    if (!appId || !appCertificate) {
      if (process.env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException({
          code: 'AGORA_NOT_CONFIGURED',
          message: 'Voice calling is not configured on the server.',
        });
      }
      const devAppId = appId || 'agora-app-id-dev-placeholder';
      const tokenPayload = `${devAppId}:${channelName}:${uid}:${Date.now() + expiresInSeconds * 1000}`;
      return {
        agoraAppId: devAppId,
        channelName,
        rtcToken: Buffer.from(tokenPayload).toString('base64'),
        uid,
        peerUid,
        expiresInSeconds,
      };
    }

    const rtcToken = RtcTokenBuilder.buildTokenWithUid(
      appId,
      appCertificate,
      channelName,
      uid,
      RtcRole.PUBLISHER,
      expiresInSeconds,
      expiresInSeconds,
    );

    return {
      agoraAppId: appId,
      channelName,
      rtcToken,
      uid,
      peerUid,
      expiresInSeconds,
    };
  }

  async getChatMessages(
    bookingId: string,
    userId: string,
    limit = 50,
    before?: string,
  ) {
    const booking = await this.resolveBooking(bookingId, userId);
    if (!booking) {
      throw new NotFoundException('Booking not found for this customer.');
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const canSend = !['draft', 'searching', 'escalated_to_ops', 'cancelled', 'failed_delivery', 'delivered', 'completed'].includes(booking.status);

    const params: any[] = [booking.id, safeLimit + 1];
    let beforeClause = '';
    if (before) {
      params.push(before);
      beforeClause = `AND m.sent_at < $${params.length}::timestamptz`;
    }

    const msgRes = await this.db.query(
      `SELECT
         m.id AS "messageId",
         LOWER(m.sender_type) AS sender,
         CASE
           WHEN LOWER(m.sender_type) = 'driver' THEN COALESCE(d.full_name, 'Driver')
           ELSE COALESCE(u.full_name, 'Customer')
         END AS "senderName",
         m.message_text AS text,
         m.sent_at AS "sentAt",
         m.read_at AS "readAt"
       FROM trip_chat_messages m
       LEFT JOIN bookings b ON b.id = m.booking_id
       LEFT JOIN drivers d ON d.id = b.assigned_driver_id
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.booking_id = $1 ${beforeClause}
       ORDER BY m.sent_at DESC
       LIMIT $2`,
      params,
    );

    const hasMore = msgRes.rows.length > safeLimit;
    const messages = msgRes.rows.slice(0, safeLimit).reverse();

    const unreadRes = await this.db.query(
      `SELECT count(*)::int AS cnt
       FROM trip_chat_messages
       WHERE booking_id = $1 AND LOWER(sender_type) = 'driver' AND read_at IS NULL`,
      [booking.id],
    );

    return {
      tripId: booking.id,
      canSend,
      unreadCount: unreadRes.rows[0]?.cnt ?? 0,
      hasMore,
      messages,
    };
  }

  // SCREEN 12 - API 4: Save Customer Chat Message
  async sendChatMessage(
    bookingId: string,
    userId: string,
    text: string,
    clientMessageId?: string,
  ) {
    const cleanText = String(text || '').trim();

    if (!cleanText) {
      throw new BadRequestException('Message text is required.');
    }

    if (cleanText.length > 1000) {
      throw new BadRequestException(
        'Message cannot exceed 1000 characters.',
      );
    }

    // Verify that this booking belongs to the logged-in customer.
    const bookingResult = await this.db.query(
      `SELECT b.id, b.status
       FROM bookings b
       INNER JOIN customer_profiles cp
         ON cp.id = b.customer_id
       WHERE b.id::text = $1
         AND cp.user_id::text = $2
       LIMIT 1`,
      [bookingId, userId],
    );

    if (!bookingResult.rows.length) {
      throw new NotFoundException(
        'Booking not found for this customer.',
      );
    }

    const bookingRow = bookingResult.rows[0];
    if (['draft', 'searching', 'escalated_to_ops'].includes(bookingRow.status)) {
      throw new ConflictException({
        code: 'NOT_ASSIGNED_YET',
        message: 'Cannot send chat messages before a driver is assigned.',
      });
    }
    if (['cancelled', 'failed_delivery', 'delivered', 'completed'].includes(bookingRow.status)) {
      throw new ConflictException({
        code: 'CHAT_READ_ONLY',
        message: 'Chat is read-only after delivery or cancellation.',
      });
    }

    const recentCountRes = await this.db.query(
      `SELECT count(*)::int AS cnt
       FROM trip_chat_messages
       WHERE booking_id = $1 AND sender_id = $2 AND sent_at > NOW() - INTERVAL '1 minute'`,
      [bookingRow.id, userId],
    );
    if (recentCountRes.rows[0].cnt >= 20) {
      throw new HttpException(
        { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many messages. Please wait a minute.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Save the message in the existing chat table (idempotent when clientMessageId is provided).
    const result = await this.db.query(
      `INSERT INTO trip_chat_messages
         (booking_id, sender_type, sender_id, message_text, client_message_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (booking_id, sender_id, client_message_id)
       WHERE client_message_id IS NOT NULL
       DO UPDATE SET message_text = EXCLUDED.message_text
       RETURNING id, sent_at`,
      [
        bookingRow.id,
        'customer',
        userId,
        cleanText,
        clientMessageId || null,
      ],
    );

    const message = result.rows[0];
    this.tripChatGateway.emitMessage(bookingRow.id, {
      messageId: message.id,
      senderType: 'customer',
      text: cleanText,
      status: 'sent',
      sentAt: message.sent_at,
    });

    return {
      messageId: message.id,
      status: 'sent',
      sentAt: message.sent_at,
    };
  }
  // SCREEN 14 - API 1: Get Live Trip Snapshot
  async getLiveTripSnapshot(bookingId: string, userId: string) {
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      throw new BadRequestException('A valid booking ID is required.');
    }

    if (!userId) {
      throw new BadRequestException('Authentication is required.');
    }

    // Verify booking ownership and fetch the latest telematics snapshot.
    const result = await this.db.query(
      `SELECT
       b.id,
       b.booking_ref,
       b.status::text AS booking_status,
       b.sla_min_temp_c,
       b.sla_max_temp_c,
       b.scheduled_delivery_eta,
       b.origin_city,
       b.destination_city,
       b.destination_lat,
       b.destination_lng,
       b.total_distance_km,
       b.digital_seal_number,
       b.is_seal_locked,

       ts.latitude,
       ts.longitude,
       ts.speed_kmh,
       ts.heading_deg,
       ts.chamber_temp_c,
       ts.iot_source,
       ts.is_mismatch_detected,
       ts.recorded_at

     FROM bookings b

     INNER JOIN customer_profiles cp
       ON cp.id = b.customer_id

     LEFT JOIN LATERAL (
       SELECT
         latitude,
         longitude,
         speed_kmh,
         heading_deg,
         chamber_temp_c,
         iot_source,
         is_mismatch_detected,
         recorded_at
       FROM telematics_snapshots
       WHERE booking_id = b.id
       ORDER BY recorded_at DESC
       LIMIT 1
     ) ts ON TRUE

     WHERE b.id::text = $1
       AND cp.user_id::text = $2
     LIMIT 1`,
      [bookingId, userId],
    );

    if (!result.rows.length) {
      throw new NotFoundException(
        'Booking not found for this customer.',
      );
    }

    const row = result.rows[0];

    const currentTemp =
      row.chamber_temp_c == null
        ? null
        : Number(row.chamber_temp_c);

    const minTemp =
      row.sla_min_temp_c == null
        ? null
        : Number(row.sla_min_temp_c);

    const maxTemp =
      row.sla_max_temp_c == null
        ? null
        : Number(row.sla_max_temp_c);

    const source = row.iot_source || 'unknown';

    const recordedAt = row.recorded_at
      ? new Date(row.recorded_at)
      : null;

    const lastUpdatedSecondsAgo = recordedAt
      ? Math.max(
        0,
        Math.floor(
          (Date.now() - recordedAt.getTime()) / 1000,
        ),
      )
      : null;

    const isRecent =
      lastUpdatedSecondsAgo !== null &&
      lastUpdatedSecondsAgo <= 60;

    const isStale =
      lastUpdatedSecondsAgo !== null &&
      lastUpdatedSecondsAgo > 300;

    let complianceStatus = isStale ? 'no_signal' : 'unknown';
    let complianceLabel = isStale ? 'Signal lost (>5 min old)' : 'Temperature data unavailable';

    if (
      !isStale &&
      currentTemp !== null &&
      minTemp !== null &&
      maxTemp !== null
    ) {
      const isWithinSla =
        currentTemp >= minTemp &&
        currentTemp <= maxTemp;

      complianceStatus = isWithinSla
        ? 'nominal'
        : 'excursion';

      complianceLabel = isWithinSla
        ? 'Continuous cooling nominal'
        : 'Temperature excursion reported';
    }

    const bookingStatus = String(
      row.booking_status || '',
    ).toLowerCase();

    const tripStatus = bookingStatus;

    const isPreTransit = ['draft', 'searching', 'escalated_to_ops', 'assigned', 'pre_cooling'].includes(bookingStatus);
    const etaLabel = !isPreTransit && row.scheduled_delivery_eta
      ? `ETA ${new Date(
        row.scheduled_delivery_eta,
      ).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      })}`
      : null;

    const sealId = row.digital_seal_number
      ? String(row.digital_seal_number).replace(/^#/, '')
      : null;

    const primaryHardwareAvailable =
      source === 'dual' || source === 'ble_hardware';

    const driverGpsAvailable =
      source === 'dual' || source === 'driver_mobile';

    let distanceRemainingKm: number | null =
      row.total_distance_km != null ? Number(row.total_distance_km) : null;
    if (['delivered', 'completed'].includes(bookingStatus)) {
      distanceRemainingKm = 0;
    } else if (
      row.latitude != null &&
      row.longitude != null &&
      row.destination_lat != null &&
      row.destination_lng != null
    ) {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const lat1 = Number(row.latitude);
      const lon1 = Number(row.longitude);
      const lat2 = Number(row.destination_lat);
      const lon2 = Number(row.destination_lng);
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const straightKm = 6371 * c;
      distanceRemainingKm = Math.round(straightKm * 1.32 * 10) / 10;
    }

    return {
      bookingRef: row.booking_ref,
      tripStatus,
      lastUpdatedSecondsAgo,

      truck: {
        lat:
          row.latitude == null
            ? null
            : Number(row.latitude),

        lng:
          row.longitude == null
            ? null
            : Number(row.longitude),

        speedKmh:
          row.speed_kmh == null
            ? null
            : Number(row.speed_kmh),

        headingDeg:
          row.heading_deg == null
            ? null
            : Number(row.heading_deg),

        distanceRemainingKm,
        etaLabel,

        // No road-name field is currently available.
        highwayLabel: null,
      },

      iot: {
        source,

        primaryGeoTracker: {
          type: primaryHardwareAvailable
            ? 'ble_hardware'
            : null,
          signal: null,
          chamberTempC: currentTemp,
          status: !primaryHardwareAvailable
            ? 'not_available'
            : isRecent
              ? 'active'
              : recordedAt
                ? 'stale'
                : 'not_available',
        },

        driverMobileGps: {
          speedKmh:
            driverGpsAvailable && row.speed_kmh != null
              ? Number(row.speed_kmh)
              : null,

          syncStatus: !driverGpsAvailable
            ? 'not_available'
            : isRecent
              ? 'synced'
              : recordedAt
                ? 'stale'
                : 'not_available',
        },

        mismatchWatchdog:
          row.is_mismatch_detected == null
            ? 'unknown'
            : row.is_mismatch_detected
              ? 'mismatch_detected'
              : 'normal',

        digitalSeal: {
          sealId,
          status:
            sealId == null
              ? 'not_available'
              : row.is_seal_locked
                ? 'locked'
                : 'unlocked',
        },
      },

      tempSla: {
        minC: minTemp,
        maxC: maxTemp,

        label:
          minTemp !== null && maxTemp !== null
            ? `${maxTemp}°C TO ${minTemp}°C SLA`
            : null,

        currentTempC: currentTemp,
        complianceStatus,
        complianceLabel,
      },
    };
  }
  // Get actual delivery timestamp for completed trips
  private async getTripDeliveredAt(
    bookingId: string,
    userId: string,
  ) {
    const result = await this.db.query(
      `SELECT
       COALESCE(
         t.handover_timestamp,
         t.outcome_selected_timestamp,
         t.delivery_arrival_timestamp
       ) AS delivered_at
     FROM bookings b
     INNER JOIN customer_profiles cp
       ON cp.id = b.customer_id
     LEFT JOIN LATERAL (
       SELECT
         handover_timestamp,
         outcome_selected_timestamp,
         delivery_arrival_timestamp
       FROM trips
       WHERE booking_id = b.id
       ORDER BY updated_at DESC
       LIMIT 1
     ) t ON TRUE
     WHERE b.id::text = $1
       AND cp.user_id::text = $2
     LIMIT 1`,
      [bookingId, userId],
    );

    const deliveredAt = result.rows[0]?.delivered_at;

    return deliveredAt
      ? new Date(deliveredAt).toISOString()
      : null;
  }

  // SCREEN 14 - API 2: Subscribe to Live Trip Updates
  streamLiveTrip(
    bookingId: string,
    userId: string,
  ) {
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      throw new BadRequestException(
        'A valid booking ID is required.',
      );
    }

    if (!userId) {
      throw new BadRequestException(
        'Authentication is required.',
      );
    }

    return interval(12000).pipe(
      startWith(0),

      // Fetch a fresh database snapshot every 12 seconds.
      concatMap(() =>
        from(
          this.getLiveTripSnapshot(bookingId, userId),
        ),
      ),

      // Convert each snapshot into an SSE event.
      concatMap(async (snapshot) => {
        if (
          ['completed', 'delivered'].includes(
            String(snapshot.tripStatus).toLowerCase(),
          )
        ) {
          const deliveredAt = await this.getTripDeliveredAt(
            bookingId,
            userId,
          );

          return {
            type: 'trip_completed',
            data: {
              deliveredAt,
            },
          };
        }

        return {
          type: 'trip_update',
          data: {
            lat: snapshot.truck.lat,
            lng: snapshot.truck.lng,
            speedKmh: snapshot.truck.speedKmh,
            chamberTempC:
              snapshot.iot.primaryGeoTracker.chamberTempC,
            distanceRemainingKm:
              snapshot.truck.distanceRemainingKm,
            etaLabel: snapshot.truck.etaLabel,
            lastUpdatedSecondsAgo:
              snapshot.lastUpdatedSecondsAgo,
            mismatchWatchdog:
              snapshot.iot.mismatchWatchdog,
            digitalSeal: snapshot.iot.digitalSeal,
          },
        };
      }),

      // Stop the stream after sending trip_completed.
      takeWhile(
        (event) => event.type !== 'trip_completed',
        true,
      ),
    );
  }
  // SCREEN 14 - API 3: Get Planned Route Polyline
  async getPlannedRoute(
    bookingId: string,
    userId: string,
  ) {
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      throw new BadRequestException(
        'A valid booking ID is required.',
      );
    }

    if (!userId) {
      throw new BadRequestException(
        'Authentication is required.',
      );
    }

    // Fetch the booking only if it belongs to this customer.
    const bookingResult = await this.db.query(
      `SELECT
       b.id,
       b.booking_ref,
       b.origin_city,
       b.origin_address,
       b.origin_lat,
       b.origin_lng,
       b.destination_city,
       b.destination_address,
       b.destination_lat,
       b.destination_lng,
       b.route_polyline_encoded,
       b.total_distance_km

     FROM bookings b

     INNER JOIN customer_profiles cp
       ON cp.id = b.customer_id

     WHERE b.id::text = $1
       AND cp.user_id::text = $2

     LIMIT 1`,
      [bookingId, userId],
    );

    if (!bookingResult.rows.length) {
      throw new NotFoundException(
        'Booking not found for this customer.',
      );
    }

    const booking = bookingResult.rows[0];

    // Fetch intermediate route stops in the correct order.
    const stopsResult = await this.db.query(
      `SELECT
       stop_label,
       stop_type,
       address,
       latitude,
       longitude
     FROM booking_stops
     WHERE booking_id = $1
     ORDER BY sequence_no ASC`,
      [booking.id],
    );

    const toNumber = (value: any): number | null =>
      value == null ? null : Number(value);

    const origin = {
      label:
        booking.origin_city ||
        booking.origin_address ||
        'Origin',
      address: booking.origin_address || null,
      lat: toNumber(booking.origin_lat),
      lng: toNumber(booking.origin_lng),
    };

    const destination = {
      label:
        booking.destination_city ||
        booking.destination_address ||
        'Destination',
      address: booking.destination_address || null,
      lat: toNumber(booking.destination_lat),
      lng: toNumber(booking.destination_lng),
    };

    // Include only stops having actual coordinates.
    const intermediateWaypoints = stopsResult.rows
      .filter(
        (stop: any) =>
          stop.latitude != null &&
          stop.longitude != null,
      )
      .map((stop: any) => ({
        lat: Number(stop.latitude),
        lng: Number(stop.longitude),
        label:
          stop.stop_label ||
          stop.address ||
          'Intermediate stop',
      }));

    const waypoints = intermediateWaypoints;

    const estimatedDurationMinutes =
      booking.pickup_window_start && booking.scheduled_delivery_eta
        ? Math.max(
          0,
          Math.round(
            (new Date(booking.scheduled_delivery_eta).getTime() -
              new Date(booking.pickup_window_start).getTime()) /
            60000,
          ),
        ) || null
        : null;

    return {
      origin,
      destination,

      encodedPolyline:
        booking.route_polyline_encoded || null,

      waypoints,

      totalDistanceKm:
        toNumber(booking.total_distance_km),

      estimatedDurationMinutes,

      mapRenderingHints: {
        originMarkerColor: 'green',
        destinationMarkerColor: 'orange',
        routeLineStyle: 'dashed',
        truckIconOverlay: true,
      },
    };
  }
  // SCREEN 14 - API 4: Get Temperature History Log
  async getTemperatureHistory(
    bookingId: string,
    userId: string,
    fromDate: string,
    toDate?: string,
    resolution = '5min',
  ) {
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      throw new BadRequestException('A valid booking ID is required.');
    }

    if (!userId) {
      throw new BadRequestException('Authentication is required.');
    }

    const allowedResolutions: Record<string, number> = {
      '1min': 1,
      '5min': 5,
      '15min': 15,
    };

    if (!allowedResolutions[resolution]) {
      throw new BadRequestException(
        'Resolution must be 1min, 5min, or 15min.',
      );
    }

    const start = new Date(fromDate);
    const end = toDate ? new Date(toDate) : new Date();

    if (
      !fromDate ||
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime())
    ) {
      throw new BadRequestException(
        'Valid from and to ISO timestamps are required.',
      );
    }

    if (start.getTime() > end.getTime()) {
      throw new BadRequestException(
        'The from date must be earlier than the to date.',
      );
    }

    // Verify booking ownership and obtain the temperature SLA.
    const bookingResult = await this.db.query(
      `SELECT
       b.id,
       b.booking_ref,
       b.sla_min_temp_c,
       b.sla_max_temp_c
     FROM bookings b
     INNER JOIN customer_profiles cp
       ON cp.id = b.customer_id
     WHERE b.id::text = $1
       AND cp.user_id::text = $2
     LIMIT 1`,
      [bookingId, userId],
    );

    if (!bookingResult.rows.length) {
      throw new NotFoundException(
        'Booking not found for this customer.',
      );
    }

    const booking = bookingResult.rows[0];

    const minC = Number(booking.sla_min_temp_c);
    const maxC = Number(booking.sla_max_temp_c);

    // Read both IoT and manual temperature readings.
    const readingsResult = await this.db.query(
      `SELECT
       ts.recorded_at AS reading_timestamp,
       ts.chamber_temp_c AS temp_c,
       'iot' AS source,
       FALSE AS flagged_excursion
     FROM telematics_snapshots ts
     WHERE ts.booking_id = $1
       AND ts.recorded_at >= $2::timestamptz
       AND ts.recorded_at <= $3::timestamptz

     UNION ALL

     SELECT
       tm.reading_timestamp,
       tm.manual_temp_c AS temp_c,
       COALESCE(tm.entry_source, 'manual') AS source,
       COALESCE(tm.is_temp_out_of_range, FALSE) AS flagged_excursion
     FROM trips t
     INNER JOIN trip_manual_temp_logs tm
       ON tm.trip_id = t.id
     WHERE t.booking_id = $1
       AND tm.reading_timestamp >= $2::timestamptz
       AND tm.reading_timestamp <= $3::timestamptz
       AND tm.manual_temp_c IS NOT NULL

     ORDER BY reading_timestamp ASC`,
      [booking.id, start.toISOString(), end.toISOString()],
    );

    const rawReadings = readingsResult.rows.map((row: any) => ({
      timestamp: new Date(row.reading_timestamp),
      tempC: Number(row.temp_c),
      source: row.source,
      flaggedExcursion: row.flagged_excursion === true,
    }));

    // Group readings into the requested chart resolution.
    const intervalMs = allowedResolutions[resolution] * 60 * 1000;

    const buckets = new Map<
      number,
      { sum: number; count: number }
    >();

    for (const reading of rawReadings) {
      const timestampMs = reading.timestamp.getTime();
      const bucketTime =
        Math.floor(timestampMs / intervalMs) * intervalMs;

      const existing = buckets.get(bucketTime) || {
        sum: 0,
        count: 0,
      };

      existing.sum += reading.tempC;
      existing.count += 1;

      buckets.set(bucketTime, existing);
    }

    const readings = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([timestamp, values]) => ({
        timestamp: new Date(timestamp).toISOString(),
        tempC: Number(
          (values.sum / values.count).toFixed(2),
        ),
      }));

    // Report readings outside the SLA or explicitly flagged by a manual log.
    const excursionEvents = rawReadings
      .filter(
        (reading) =>
          reading.flaggedExcursion ||
          reading.tempC < minC ||
          reading.tempC > maxC,
      )
      .map((reading) => ({
        timestamp: reading.timestamp.toISOString(),
        tempC: reading.tempC,
        source: reading.source,
      }));

    // Select up to three representative X-axis labels.
    const labelIndexes =
      readings.length <= 3
        ? readings.map((_, index) => index)
        : [
          0,
          Math.floor((readings.length - 1) / 2),
          readings.length - 1,
        ];

    const xAxisLabels = [
      ...new Set(labelIndexes),
    ].map((index) => {
      const timestamp = new Date(readings[index].timestamp);

      return timestamp.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      });
    });

    const actualTemps = rawReadings.map(
      (reading) => reading.tempC,
    );

    const lowestTemp =
      actualTemps.length > 0
        ? Math.min(minC, ...actualTemps)
        : minC;

    const highestTemp =
      actualTemps.length > 0
        ? Math.max(maxC, ...actualTemps)
        : maxC;

    return {
      sla: {
        minC,
        maxC,
      },

      readings,

      excursionEvents,

      chartMeta: {
        xAxisLabels,
        yAxisMinC: Math.floor(lowestTemp - 1),
        yAxisMaxC: Math.ceil(highestTemp + 1),
      },
    };
  }
  // SCREEN 16 - API 1: Get Full Trip Temperature Analytics
  async getTemperatureAnalytics(
    bookingId: string,
    userId: string,
    resolution = '15min',
    includeHumidity = 'false',
  ) {
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      throw new BadRequestException('A valid booking ID is required.');
    }

    if (!userId) {
      throw new BadRequestException('Authentication is required.');
    }

    const resolutionMinutes: Record<string, number> = {
      '1min': 1,
      '5min': 5,
      '15min': 15,
      '1hr': 60,
    };

    const bucketMinutes = resolutionMinutes[resolution];
    if (!bucketMinutes) {
      throw new BadRequestException(
        'Resolution must be 1min, 5min, 15min, or 1hr.',
      );
    }

    const wantsHumidity =
      String(includeHumidity).toLowerCase() === 'true';

    // Verify that the booking belongs to the authenticated customer.
    const bookingResult = await this.db.query(
      `SELECT
         b.id,
         b.booking_ref,
         b.sla_min_temp_c,
         b.sla_max_temp_c,
         b.target_setpoint_c
       FROM bookings b
       INNER JOIN customer_profiles cp
         ON cp.id = b.customer_id
       WHERE b.id::text = $1
         AND cp.user_id::text = $2
       LIMIT 1`,
      [bookingId, userId],
    );

    if (!bookingResult.rows.length) {
      throw new NotFoundException(
        'Booking not found for this customer.',
      );
    }

    const booking = bookingResult.rows[0];
    const lowerBreachLimitC =
      booking.sla_min_temp_c == null
        ? null
        : Number(booking.sla_min_temp_c);
    const upperBreachLimitC =
      booking.sla_max_temp_c == null
        ? null
        : Number(booking.sla_max_temp_c);
    const chamberSetpointC =
      booking.target_setpoint_c == null
        ? null
        : Number(booking.target_setpoint_c);

    // Read every temperature record stored for this booking.
    // GPS coordinates are available on IoT snapshots. Manual entries do not
    // have GPS coordinates in the currently-used schema.
    const readingsResult = await this.db.query(
      `SELECT
         ts.recorded_at AS reading_timestamp,
         ts.chamber_temp_c AS temp_c,
         ts.latitude AS gps_lat,
         ts.longitude AS gps_lng,
         'iot'::text AS source,
         FALSE AS flagged_excursion
       FROM telematics_snapshots ts
       WHERE ts.booking_id = $1
         AND ts.chamber_temp_c IS NOT NULL

       UNION ALL

       SELECT
         tm.reading_timestamp,
         tm.manual_temp_c AS temp_c,
         NULL::double precision AS gps_lat,
         NULL::double precision AS gps_lng,
         COALESCE(tm.entry_source, 'manual')::text AS source,
         COALESCE(tm.is_temp_out_of_range, FALSE) AS flagged_excursion
       FROM trips t
       INNER JOIN trip_manual_temp_logs tm
         ON tm.trip_id = t.id
       WHERE t.booking_id = $1
         AND tm.manual_temp_c IS NOT NULL

       ORDER BY reading_timestamp ASC`,
      [booking.id],
    );

    const rawReadings = readingsResult.rows
      .map((row: any) => ({
        timestamp: new Date(row.reading_timestamp),
        tempC: Number(row.temp_c),
        gpsLat:
          row.gps_lat == null ? null : Number(row.gps_lat),
        gpsLng:
          row.gps_lng == null ? null : Number(row.gps_lng),
        source: String(row.source || 'unknown'),
        flaggedExcursion: row.flagged_excursion === true,
      }))
      .filter(
        (reading: any) =>
          !Number.isNaN(reading.timestamp.getTime()) &&
          Number.isFinite(reading.tempC),
      )
      .sort(
        (a: any, b: any) =>
          a.timestamp.getTime() - b.timestamp.getTime(),
      );

    const bucketSizeMs = bucketMinutes * 60 * 1000;
    const buckets = new Map<number, any>();

    // Average readings inside each requested chart interval.
    for (const reading of rawReadings) {
      const timestampMs = reading.timestamp.getTime();
      const bucketStart =
        Math.floor(timestampMs / bucketSizeMs) * bucketSizeMs;

      let bucket = buckets.get(bucketStart);
      if (!bucket) {
        bucket = {
          timestampMs: bucketStart,
          tempSum: 0,
          count: 0,
          gpsLat: null,
          gpsLng: null,
          flaggedExcursion: false,
          source: reading.source,
        };
        buckets.set(bucketStart, bucket);
      }

      bucket.tempSum += reading.tempC;
      bucket.count += 1;
      bucket.flaggedExcursion =
        bucket.flaggedExcursion || reading.flaggedExcursion;
      bucket.source = reading.source;

      // Keep the latest available GPS pair in this bucket.
      if (reading.gpsLat !== null && reading.gpsLng !== null) {
        bucket.gpsLat = reading.gpsLat;
        bucket.gpsLng = reading.gpsLng;
      }
    }

    const chartReadings = Array.from(buckets.values())
      .sort((a: any, b: any) => a.timestampMs - b.timestampMs)
      .map((bucket: any) => ({
        timestamp: new Date(bucket.timestampMs).toISOString(),
        timestampMs: bucket.timestampMs,
        tempC: Number((bucket.tempSum / bucket.count).toFixed(2)),
        gpsLat: bucket.gpsLat,
        gpsLng: bucket.gpsLng,
        flaggedExcursion: bucket.flaggedExcursion,
        source: bucket.source,
      }));

    const hasSla =
      lowerBreachLimitC !== null &&
      upperBreachLimitC !== null &&
      Number.isFinite(lowerBreachLimitC) &&
      Number.isFinite(upperBreachLimitC);

    const isBreach = (reading: any) =>
      reading.flaggedExcursion ||
      (hasSla &&
        (reading.tempC < lowerBreachLimitC! ||
          reading.tempC > upperBreachLimitC!));

    // Count contiguous out-of-range chart intervals as separate excursions.
    // Excursion minutes are interval-based estimates at the selected resolution.
    const excursionEvents: any[] = [];
    let currentEvent: any = null;

    for (const reading of chartReadings) {
      if (isBreach(reading)) {
        if (!currentEvent) {
          currentEvent = {
            startAt: reading.timestamp,
            endAt: reading.timestamp,
            durationMinutes: bucketMinutes,
            minTempC: reading.tempC,
            maxTempC: reading.tempC,
            readingCount: 1,
            source: reading.source,
          };
        } else {
          currentEvent.endAt = reading.timestamp;
          currentEvent.durationMinutes += bucketMinutes;
          currentEvent.minTempC = Math.min(
            currentEvent.minTempC,
            reading.tempC,
          );
          currentEvent.maxTempC = Math.max(
            currentEvent.maxTempC,
            reading.tempC,
          );
          currentEvent.readingCount += 1;
        }
      } else if (currentEvent) {
        excursionEvents.push(currentEvent);
        currentEvent = null;
      }
    }

    if (currentEvent) {
      excursionEvents.push(currentEvent);
    }

    const breachBucketCount = chartReadings.filter(isBreach).length;
    const breachCount = excursionEvents.length;
    const totalExcursionMinutes =
      breachBucketCount * bucketMinutes;

    const compliancePercent =
      hasSla && chartReadings.length > 0
        ? Number(
          (
            ((chartReadings.length - breachBucketCount) /
              chartReadings.length) *
            100
          ).toFixed(2),
        )
        : null;

    const actualTemps = rawReadings.map(
      (reading: any) => reading.tempC,
    );
    const minTempC =
      actualTemps.length > 0 ? Math.min(...actualTemps) : null;
    const maxTempC =
      actualTemps.length > 0 ? Math.max(...actualTemps) : null;

    // Mean Kinetic Temperature, using the common activation-energy value
    // for the calculation. It is null when no temperature readings exist.
    let mktC: number | null = null;
    if (actualTemps.length > 0) {
      const activationEnergy = 83144;
      const gasConstant = 8.314;
      const averageThermalLoad = actualTemps.reduce(
        (total: number, tempC: number) => {
          const tempKelvin = tempC + 273.15;
          return (
            total +
            Math.exp(-activationEnergy / (gasConstant * tempKelvin))
          );
        },
        0,
      ) / actualTemps.length;

      if (averageThermalLoad > 0 && averageThermalLoad < 1) {
        const mktKelvin =
          -activationEnergy /
          (gasConstant * Math.log(averageThermalLoad));
        mktC = Number((mktKelvin - 273.15).toFixed(2));
      }
    }

    const allYAxisValues = [
      ...actualTemps,
      ...(lowerBreachLimitC === null ? [] : [lowerBreachLimitC]),
      ...(upperBreachLimitC === null ? [] : [upperBreachLimitC]),
      ...(chamberSetpointC === null ? [] : [chamberSetpointC]),
    ];

    const yAxisMinC =
      allYAxisValues.length > 0
        ? Math.floor(Math.min(...allYAxisValues) - 1)
        : null;
    const yAxisMaxC =
      allYAxisValues.length > 0
        ? Math.ceil(Math.max(...allYAxisValues) + 1)
        : null;

    const slaLabel =
      chamberSetpointC !== null && lowerBreachLimitC !== null
        ? `${chamberSetpointC}°C TO ${lowerBreachLimitC}°C SLA`
        : upperBreachLimitC !== null && lowerBreachLimitC !== null
          ? `${upperBreachLimitC}°C TO ${lowerBreachLimitC}°C SLA`
          : null;

    const lines: any[] = [];
    if (upperBreachLimitC !== null) {
      lines.push({
        id: 'upper_breach',
        labelKey: 'Upper Breach Limit',
        valueC: upperBreachLimitC,
        style: 'dashed_red',
      });
    }
    if (chamberSetpointC !== null) {
      lines.push({
        id: 'setpoint',
        labelKey: 'Chamber Setpoint',
        valueC: chamberSetpointC,
        style: 'dashed_green',
      });
    }
    if (lowerBreachLimitC !== null) {
      lines.push({
        id: 'lower_breach',
        labelKey: 'Lower Breach Limit',
        valueC: lowerBreachLimitC,
        style: 'dashed_blue',
      });
    }
    lines.push({
      id: 'actual_temp',
      labelKey: 'Actual Temperature',
      style: 'solid_green',
    });

    const dataCoveragePercent =
      rawReadings.length > 0
        ? Math.min(
          100,
          Number(
            (
              (rawReadings.length /
                Math.max(
                  1,
                  Math.ceil(
                    (new Date(rawReadings[rawReadings.length - 1].timestamp).getTime() -
                      new Date(rawReadings[0].timestamp).getTime()) /
                    (5 * 60 * 1000),
                  ) + 1,
                )) *
              100
            ).toFixed(2),
          ),
        )
        : 0;

    return {
      bookingRef: booking.booking_ref,
      compliancePercent,
      dataCoveragePercent,
      breachCount,
      totalExcursionMinutes,
      sla: {
        upperBreachLimitC,
        lowerBreachLimitC,
        chamberSetpointC,
        label: slaLabel,
      },
      stats: {
        minTempC,
        maxTempC,
        mktC,
        // The inspected application schema has no confirmed humidity column.
        // Return null rather than fabricate a humidity measurement.
        avgHumidityPercent: null,
      },
      chartMeta: {
        xAxisStart:
          chartReadings.length > 0
            ? chartReadings[0].timestamp
            : null,
        xAxisEnd:
          chartReadings.length > 0
            ? chartReadings[chartReadings.length - 1].timestamp
            : null,
        yAxisMinC,
        yAxisMaxC,
        lines,
      },
      readings: chartReadings.map((reading: any) => ({
        timestamp: reading.timestamp,
        tempC: reading.tempC,
        // Humidity and readable place labels are not present in the
        // currently-confirmed schema, so these remain null.
        humidityPercent: wantsHumidity ? null : undefined,
        gpsLat: reading.gpsLat,
        gpsLng: reading.gpsLng,
        locationLabel: null,
      })),
      excursionEvents,
    };
  }

  // SCREEN 14 - API 5: Get Trip Milestones Timeline
  async getTripMilestones(
    bookingId: string,
    userId: string,
  ) {
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      throw new BadRequestException(
        'A valid booking ID is required.',
      );
    }

    if (!userId) {
      throw new BadRequestException(
        'Authentication is required.',
      );
    }

    // Find the customer's booking and its latest trip record.
    const bookingResult = await this.db.query(
      `SELECT
       b.id,
       b.booking_ref,
       b.status::text AS booking_status,
       b.created_at,
       b.updated_at,
       b.is_precooling_passed,
       b.precooling_verified_temp_c,
       b.precooling_verified_at,
       b.target_setpoint_c,
       b.digital_seal_number,
       b.scheduled_delivery_eta,
       b.destination_city,

       cov.is_verified AS otp_verified,
       cov.verified_at AS otp_verified_at,

       ts.chamber_temp_c AS last_chamber_temp_c,
       ts.recorded_at AS last_telemetry_at,

       t.id AS trip_id,
       t.precooling_chamber_temp_c,
       t.precooling_time_target_reached,
       t.loading_door_close_timestamp,
       t.loading_sequence_confirmed,
       t.loading_status,
       t.loading_carton_count,
       t.cargo_intake_temp_c,
       t.bolt_seal_number,
       t.pickup_completed_timestamp,
t.delivery_arrival_timestamp,
t.handover_timestamp,
t.handover_notes

     FROM bookings b
     INNER JOIN customer_profiles cp
       ON cp.id = b.customer_id

     LEFT JOIN consignee_otp_verifications cov
       ON cov.booking_id = b.id

     LEFT JOIN LATERAL (
       SELECT chamber_temp_c, recorded_at
       FROM telematics_snapshots
       WHERE booking_id = b.id
       ORDER BY recorded_at DESC
       LIMIT 1
     ) ts ON TRUE

     LEFT JOIN LATERAL (
       SELECT *
       FROM trips
       WHERE booking_id = b.id
       ORDER BY updated_at DESC
       LIMIT 1
     ) t ON TRUE

     WHERE b.id::text = $1
       AND cp.user_id::text = $2
     LIMIT 1`,
      [bookingId, userId],
    );

    if (!bookingResult.rows.length) {
      throw new NotFoundException(
        'Booking not found for this customer.',
      );
    }

    const row = bookingResult.rows[0];

    // Fetch the latest actual trip checkpoint, if available.
    let checkpoint: any = null;

    if (row.trip_id) {
      const checkpointResult = await this.db.query(
        `SELECT
         milestone_type,
         checkpoint_name,
         vehicle_speed_kmph,
         notes,
         logged_at
       FROM trip_checkpoints
       WHERE trip_id = $1
       ORDER BY logged_at DESC
       LIMIT 1`,
        [row.trip_id],
      );

      checkpoint = checkpointResult.rows[0] || null;
    }

    const toIso = (value: any): string | null =>
      value ? new Date(value).toISOString() : null;

    const bStatus = String(row.booking_status || '').toLowerCase();
    const isOnRoad = ['at_pickup', 'loading', 'in_transit', 'en_route', 'at_checkpoint', 'at_delivery'].includes(
      bStatus,
    );
    const isDeliveredOrDone =
      ['delivered', 'completed', 'disputed', 'delivery_rejected'].includes(bStatus) ||
      row.handover_timestamp != null ||
      row.otp_verified === true;

    // 1. Pre-cooling verification
    const precoolingCompleted =
      row.is_precooling_passed === true ||
      row.precooling_verified_at != null ||
      row.precooling_time_target_reached != null ||
      isOnRoad ||
      isDeliveredOrDone;

    const precoolingTemp =
      row.precooling_verified_temp_c ??
      row.precooling_chamber_temp_c;

    const precoolingLabel =
      precoolingTemp != null
        ? `Pre-Cooling Verified (${Number(precoolingTemp)}°C)`
        : row.target_setpoint_c != null
          ? `Pre-Cooling Verified (Target ${Number(row.target_setpoint_c)}°C)`
          : 'Pre-Cooling Verified';

    // 2. Cargo loaded and sealed
    const cargoLoaded =
      row.loading_sequence_confirmed === true ||
      row.loading_door_close_timestamp != null ||
      row.pickup_completed_timestamp != null ||
      ['in_transit', 'en_route', 'at_checkpoint', 'at_delivery'].includes(bStatus) ||
      isDeliveredOrDone;

    const sealNumber =
      row.bolt_seal_number ||
      row.digital_seal_number;

    const cargoLabel = cargoLoaded
      ? `Cargo Loaded & Sealed${sealNumber ? ` (#${String(sealNumber).replace(/^#/, '')})` : ''}`
      : 'Cargo Loaded & Sealed';

    const cargoDetailParts: string[] = [];

    if (row.cargo_intake_temp_c != null) {
      cargoDetailParts.push(
        `Loading probe: ${Number(row.cargo_intake_temp_c)}°C`,
      );
    }

    if (row.loading_carton_count != null) {
      cargoDetailParts.push(
        `${row.loading_carton_count} Cartons`,
      );
    }

    // 3. Latest actual in-transit checkpoint
    const checkpointCompleted = checkpoint != null || isDeliveredOrDone;

    const checkpointName =
      checkpoint?.checkpoint_name ||
      checkpoint?.milestone_type ||
      (isDeliveredOrDone ? 'Transit Completed' : 'Checkpoint recorded');

    const checkpointLabel =
      `In Transit · ${checkpointName}`;

    const checkpointDetailParts: string[] = [];

    if (checkpoint?.vehicle_speed_kmph != null) {
      checkpointDetailParts.push(
        `Speed ${checkpoint.vehicle_speed_kmph} km/h`,
      );
    }

    if (checkpoint?.notes) {
      checkpointDetailParts.push(checkpoint.notes);
    } else if (isDeliveredOrDone && row.last_chamber_temp_c != null) {
      checkpointDetailParts.push(
        `Last recorded chamber: ${Number(row.last_chamber_temp_c)}°C`,
      );
    }

    // 4. Delivery dock handover
    const handoverCompleted = isDeliveredOrDone;

    const etaLabel = row.scheduled_delivery_eta
      ? new Date(row.scheduled_delivery_eta)
        .toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Asia/Kolkata',
        })
      : null;

    const handoverLabel =
      row.destination_city
        ? `${row.destination_city} Dock Handover${isOnRoad && etaLabel ? ` (ETA ${etaLabel})` : ''}`
        : 'Delivery Dock Handover';

    const handoverDetail = handoverCompleted
      ? row.handover_notes ||
      (bStatus === 'disputed'
        ? 'Issue / Claim reported by receiver'
        : bStatus === 'delivery_rejected'
          ? 'Delivery rejected at dock'
          : row.otp_verified
            ? 'Consignee 4-digit OTP verified'
            : 'Delivered & signed off')
      : 'Consignee 4-digit OTP required for sign off';

    return {
      milestones: [
        {
          id: 'booking_confirmed',
          label: `Booking Confirmed (${row.booking_ref})`,
          status: 'completed',
          completedAt: toIso(row.created_at),
          detail: row.target_setpoint_c != null ? `Setpoint ${Number(row.target_setpoint_c)}°C` : 'Reefer assigned',
        },
        {
          id: 'pre_cooling_verified',
          label: precoolingLabel,
          status: precoolingCompleted
            ? 'completed'
            : ['assigned', 'driver_assigned', 'confirmed', 'pre_cooling'].includes(bStatus)
              ? 'active'
              : 'pending',
          completedAt: precoolingCompleted
            ? toIso(
              row.precooling_verified_at ||
              row.precooling_time_target_reached ||
              row.created_at,
            )
            : null,
          detail: precoolingCompleted ? 'Chamber target achieved' : null,
        },
        {
          id: 'cargo_loaded_sealed',
          label: cargoLabel,
          status: cargoLoaded
            ? 'completed'
            : ['at_pickup', 'loading'].includes(bStatus)
              ? 'active'
              : 'pending',
          completedAt: cargoLoaded
            ? toIso(
              row.loading_door_close_timestamp ||
              row.pickup_completed_timestamp ||
              row.created_at,
            )
            : null,
          detail: cargoDetailParts.length
            ? cargoDetailParts.join(' · ')
            : cargoLoaded
              ? 'Reefer door sealed'
              : null,
        },
        {
          id: 'in_transit_checkpoint',
          label: checkpointLabel,
          status: checkpointCompleted
            ? 'completed'
            : isOnRoad
              ? 'active'
              : 'pending',
          completedAt: checkpointCompleted
            ? toIso(
              checkpoint?.logged_at ||
              row.delivery_arrival_timestamp ||
              row.last_telemetry_at ||
              row.updated_at,
            )
            : null,
          detail: checkpointDetailParts.length
            ? checkpointDetailParts.join(' · ')
            : null,
        },
        {
          id: 'delivery_dock_handover',
          label: handoverLabel,
          status: handoverCompleted
            ? 'completed'
            : bStatus === 'at_delivery'
              ? 'active'
              : 'pending',
          completedAt: handoverCompleted
            ? toIso(
              row.handover_timestamp ||
              row.otp_verified_at ||
              row.updated_at,
            )
            : null,
          detail: handoverDetail,
        },
      ],
    };
  }
  // SCREEN 14 - API 6: Trigger Emergency / Excursion Action
  async triggerExcursionAction(
    bookingId: string,
    userId: string,
    body: {
      action: string;
      customerNote?: string;
    },
  ) {
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      throw new BadRequestException(
        'A valid booking ID is required.',
      );
    }

    if (!userId) {
      throw new BadRequestException(
        'Authentication is required.',
      );
    }

    const allowedActions = [
      'continue_trip',
      'divert_cold_store',
      'call_24x7_noc',
      'emergency_sos',
    ];

    const action = String(body?.action || '').toLowerCase();
    const customerNote = String(
      body?.customerNote || '',
    ).trim();

    if (!allowedActions.includes(action)) {
      throw new BadRequestException(
        'Invalid action. Allowed actions: continue_trip, divert_cold_store, call_24x7_noc, emergency_sos.',
      );
    }

    if (customerNote.length > 2000) {
      throw new BadRequestException(
        'Customer note cannot exceed 2000 characters.',
      );
    }

    // Verify this booking belongs to the logged-in customer.
    const bookingResult = await this.db.query(
      `SELECT
       b.id,
       b.booking_ref,
       cp.id AS customer_id
     FROM bookings b
     INNER JOIN customer_profiles cp
       ON cp.id = b.customer_id
     WHERE b.id::text = $1
       AND cp.user_id::text = $2
     LIMIT 1`,
      [bookingId, userId],
    );

    if (!bookingResult.rows.length) {
      throw new NotFoundException(
        'Booking not found for this customer.',
      );
    }

    const booking = bookingResult.rows[0];

    const actionDetails: Record<
      string,
      { title: string; message: string }
    > = {
      continue_trip: {
        title: 'Customer Requested to Continue Trip',
        message:
          'Your request to continue the trip has been recorded for operations review.',
      },
      divert_cold_store: {
        title: 'Customer Requested Cold Store Diversion',
        message:
          'Your cold-store diversion request has been recorded for operations review.',
      },
      call_24x7_noc: {
        title: 'Customer Requested 24/7 NOC Callback',
        message:
          'Your NOC callback request has been recorded. Live callback dispatch is not configured.',
      },
      emergency_sos: {
        title: 'Customer Triggered Emergency SOS',
        message:
          'Your emergency SOS request has been recorded. Live emergency paging is not configured.',
      },
    };

    // Generate a unique operations case reference.
    const caseRef =
      'NOC-' +
      new Date().getFullYear() +
      '-' +
      crypto.randomBytes(4).toString('hex').toUpperCase();

    const description = [
      `Customer action: ${action}`,
      `Booking reference: ${booking.booking_ref}`,
      `Customer note: ${customerNote || 'No additional note provided.'}`,
    ].join('\n');

    // Create an operations support ticket.
    const ticketResult = await this.db.query(
      `INSERT INTO support_tickets (
       ticket_code,
       customer_id,
       booking_id,
       issue_category,
       title,
       description,
       status
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'open')
     RETURNING id, ticket_code, created_at`,
      [
        caseRef,
        booking.customer_id,
        booking.id,
        'trip_excursion_action',
        actionDetails[action].title,
        description,
      ],
    );

    const ticket = ticketResult.rows[0];

    return {
      actionId: `act_${ticket.id}`,
      action,
      status: 'acknowledged',
      message: actionDetails[action].message,
      estimatedResponseMinutes: null,
      caseRef: ticket.ticket_code,
    };
  }
}
