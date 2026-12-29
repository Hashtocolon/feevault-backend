import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { PhonePeService } from '../bookings/phonepe.service';

@Injectable()
export class AdhocService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    @Inject(forwardRef(() => PhonePeService))
    private readonly phonePeService: PhonePeService,
  ) {}

  async onModuleInit() {
    await this.db.query(`
      CREATE TABLE IF NOT EXISTS adhoc_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id UUID NOT NULL,
        user_id UUID NOT NULL,
        request_ref TEXT NOT NULL,
        origin_address TEXT NOT NULL,
        destination_address TEXT NOT NULL,
        total_distance_km NUMERIC(10, 2) DEFAULT 0,
        pickup_date TEXT,
        pickup_time TEXT,
        delivery_deadline TEXT,
        special_conditions TEXT,
        vehicle_class_id TEXT,
        temp_band_id TEXT,
        cargo_description TEXT,
        weight_ton NUMERIC(10, 2) DEFAULT 0,
        declared_value_inr NUMERIC(14, 2) DEFAULT 0,
        eway_bill_number TEXT,
        status TEXT NOT NULL DEFAULT 'open_for_quotes',
        selected_quote_id UUID,
        booking_id UUID,
        paid_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await this.db.query(`
      CREATE TABLE IF NOT EXISTS adhoc_quotes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        request_id UUID NOT NULL REFERENCES adhoc_requests(id) ON DELETE CASCADE,
        vendor_id UUID,
        driver_id UUID,
        vehicle_id UUID,
        vendor_quoted_amount NUMERIC(12, 2) NOT NULL,
        zoopp_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
        zoopp_commission_amount NUMERIC(12, 2) NOT NULL,
        customer_final_amount NUMERIC(12, 2) NOT NULL,
        notes TEXT,
        is_selected_for_customer BOOLEAN NOT NULL DEFAULT FALSE,
        status TEXT NOT NULL DEFAULT 'submitted',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  private async resolveCustomerId(userId: string): Promise<string> {
    const cp = await this.db.query(
      `SELECT id FROM customer_profiles WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    if (cp.rows.length > 0) return cp.rows[0].id;
    const newId = randomUUID();
    await this.db.query(
      `INSERT INTO customer_profiles (id, user_id, company_name) VALUES ($1, $2, 'Zoopp Customer') ON CONFLICT DO NOTHING`,
      [newId, userId],
    );
    return newId;
  }

  async createRequest(userId: string, body: any) {
    if (!body?.originAddress || !body?.destinationAddress) {
      throw new BadRequestException('Origin and destination addresses are required.');
    }
    const customerId = await this.resolveCustomerId(userId);
    const requestRef = `ADH-${new Date().getFullYear()}-${String(Math.floor(10000 + Math.random() * 90000))}`;

    const res = await this.db.query(
      `INSERT INTO adhoc_requests (
         customer_id, user_id, request_ref,
         origin_address, destination_address, total_distance_km,
         pickup_date, pickup_time, delivery_deadline, special_conditions,
         vehicle_class_id, temp_band_id, cargo_description,
         weight_ton, declared_value_inr, eway_bill_number, status
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'open_for_quotes')
       RETURNING *`,
      [
        customerId,
        userId,
        requestRef,
        String(body.originAddress).trim(),
        String(body.destinationAddress).trim(),
        Number(body.totalDistanceKm || 0),
        body.pickupDate || null,
        body.pickupTime || null,
        body.deliveryDeadline || null,
        body.specialConditions || null,
        body.vehicleClassId || null,
        body.tempBandId || null,
        body.cargoDescription || 'Cold-Chain Cargo',
        Number(body.weightTon || 0),
        Number(body.declaredValueInr || 0),
        body.ewayBillNumber || null,
      ],
    );

    return { success: true, data: res.rows[0] };
  }

  async listCustomerRequests(userId: string) {
    const res = await this.db.query(
      `SELECT
         ar.*,
         aq.id AS quote_id,
         aq.vendor_quoted_amount,
         aq.zoopp_commission_pct,
         aq.zoopp_commission_amount,
         aq.customer_final_amount,
         aq.notes AS quote_notes,
         v.registration_number AS vehicle_number,
         COALESCE(v.vehicle_class_label, v.vehicle_class, ar.vehicle_class_id) AS vehicle_class,
         d.full_name AS driver_name,
         CASE WHEN ar.status = 'paid_confirmed' THEN d.mobile_number ELSE NULL END AS driver_phone,
         (SELECT COUNT(*)::int FROM adhoc_quotes q WHERE q.request_id = ar.id) AS quotes_count
       FROM adhoc_requests ar
       LEFT JOIN adhoc_quotes aq ON aq.id = ar.selected_quote_id
       LEFT JOIN vehicles v ON v.id = aq.vehicle_id
       LEFT JOIN drivers d ON d.id = aq.driver_id
       WHERE ar.user_id = $1
       ORDER BY ar.created_at DESC`,
      [userId],
    );
    return { success: true, data: res.rows };
  }

  async getRequestDetail(userId: string, requestId: string) {
    const res = await this.db.query(
      `SELECT
         ar.*,
         aq.id AS quote_id,
         aq.vendor_quoted_amount,
         aq.zoopp_commission_pct,
         aq.zoopp_commission_amount,
         aq.customer_final_amount,
         aq.notes AS quote_notes,
         v.registration_number AS vehicle_number,
         COALESCE(v.vehicle_class_label, v.vehicle_class, ar.vehicle_class_id) AS vehicle_class,
         d.full_name AS driver_name,
         d.average_rating AS driver_rating,
         CASE WHEN ar.status = 'paid_confirmed' THEN d.mobile_number ELSE NULL END AS driver_phone,
         (SELECT COUNT(*)::int FROM adhoc_quotes q WHERE q.request_id = ar.id) AS quotes_count
       FROM adhoc_requests ar
       LEFT JOIN adhoc_quotes aq ON aq.id = ar.selected_quote_id
       LEFT JOIN vehicles v ON v.id = aq.vehicle_id
       LEFT JOIN drivers d ON d.id = aq.driver_id
       WHERE ar.id = $1 AND ar.user_id = $2
       LIMIT 1`,
      [requestId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Ad-Hoc requirement not found.');
    }
    return { success: true, data: res.rows[0] };
  }

  async submitQuote(
    requestId: string,
    body: {
      vendorId?: string;
      driverId?: string;
      vehicleId?: string;
      vendorQuotedAmount: number;
      notes?: string;
    },
  ) {
    const reqRes = await this.db.query(
      `SELECT id, status FROM adhoc_requests WHERE id = $1 LIMIT 1`,
      [requestId],
    );
    if (reqRes.rows.length === 0) {
      throw new NotFoundException('Ad-Hoc requirement not found.');
    }
    if (['paid_confirmed', 'closed', 'cancelled'].includes(reqRes.rows[0].status)) {
      throw new BadRequestException('This requirement is already closed.');
    }
    const vendorAmt = Number(body.vendorQuotedAmount);
    if (!Number.isFinite(vendorAmt) || vendorAmt <= 0) {
      throw new BadRequestException('Valid quote amount is required.');
    }
    const pct = 10;
    const commAmt = Number(((vendorAmt * pct) / 100).toFixed(2));
    const finalAmt = Number((vendorAmt + commAmt).toFixed(2));

    const ins = await this.db.query(
      `INSERT INTO adhoc_quotes (
         request_id, vendor_id, driver_id, vehicle_id,
         vendor_quoted_amount, zoopp_commission_pct, zoopp_commission_amount,
         customer_final_amount, notes, status
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'submitted')
       RETURNING *`,
      [
        requestId,
        body.vendorId || null,
        body.driverId || null,
        body.vehicleId || null,
        vendorAmt,
        pct,
        commAmt,
        finalAmt,
        body.notes || 'All-inclusive trip quote (toll & OT included; halting extra if delayed).',
      ],
    );
    return { success: true, data: ins.rows[0] };
  }

  async adminListRequests() {
    const reqs = await this.db.query(
      `SELECT ar.*, cp.company_name AS customer_name
       FROM adhoc_requests ar
       LEFT JOIN customer_profiles cp ON cp.id = ar.customer_id
       ORDER BY ar.created_at DESC`,
    );
    const quotes = await this.db.query(
      `SELECT aq.*, v.registration_number AS vehicle_number, d.full_name AS driver_name
       FROM adhoc_quotes aq
       LEFT JOIN vehicles v ON v.id = aq.vehicle_id
       LEFT JOIN drivers d ON d.id = aq.driver_id
       ORDER BY aq.customer_final_amount ASC`,
    );
    return { success: true, requests: reqs.rows, quotes: quotes.rows };
  }

  async adminSelectBestQuote(requestId: string, quoteId: string) {
    const qRes = await this.db.query(
      `SELECT * FROM adhoc_quotes WHERE id = $1 AND request_id = $2 LIMIT 1`,
      [quoteId, requestId],
    );
    if (qRes.rows.length === 0) {
      throw new NotFoundException('Quote not found for this Ad-Hoc request.');
    }
    await this.db.query(
      `UPDATE adhoc_quotes SET is_selected_for_customer = (id = $1), status = CASE WHEN id = $1 THEN 'sent_to_customer' ELSE status END WHERE request_id = $2`,
      [quoteId, requestId],
    );
    const upd = await this.db.query(
      `UPDATE adhoc_requests SET selected_quote_id = $1, status = 'quote_ready', updated_at = NOW() WHERE id = $2 RETURNING *`,
      [quoteId, requestId],
    );
    return { success: true, data: upd.rows[0], quote: qRes.rows[0] };
  }

  async initiatePayment(userId: string, requestId: string) {
    const res = await this.db.query(
      `SELECT ar.*, aq.customer_final_amount, u.mobile_number
       FROM adhoc_requests ar
       JOIN adhoc_quotes aq ON aq.id = ar.selected_quote_id
       JOIN users u ON u.id = ar.user_id
       WHERE ar.id = $1 AND ar.user_id = $2
       LIMIT 1`,
      [requestId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Selected quote not ready for this Ad-Hoc request.');
    }
    const row = res.rows[0];
    if (row.status === 'paid_confirmed' && row.booking_id) {
      return {
        success: true,
        alreadyPaid: true,
        paymentStatus: 'paid',
        bookingId: row.booking_id,
      };
    }

    const amountMinor = Math.max(100, Math.round(Number(row.customer_final_amount) * 100));
    const merchantTransactionId = `ADH_${requestId.replace(/-/g, '').slice(0, 14)}_${Date.now()}`;
    const apiPublicUrl = (process.env.API_PUBLIC_URL || 'https://zoopp-backend.onrender.com').replace(/\/$/, '');

    const payment = await this.phonePeService.initiatePayment({
      merchantTransactionId,
      merchantUserId: userId,
      amountMinor,
      mobileNumber: row.mobile_number || undefined,
      redirectUrl: `${apiPublicUrl}/api/v1/bookings/payment/return/${merchantTransactionId}`,
      callbackUrl: `${apiPublicUrl}/api/v1/bookings/payment/callback`,
    });

    return {
      success: true,
      requestId,
      merchantTransactionId,
      paymentUrl: payment.paymentUrl,
      customerFinalAmount: Number(row.customer_final_amount),
    };
  }

  async finalizePaidRequestByHexPrefix(hexPrefix: string): Promise<string | null> {
    const reqRes = await this.db.query(
      `SELECT ar.*, aq.driver_id, aq.vehicle_id, aq.customer_final_amount, aq.zoopp_commission_amount
       FROM adhoc_requests ar
       LEFT JOIN adhoc_quotes aq ON aq.id = ar.selected_quote_id
       WHERE replace(ar.id::text, '-', '') LIKE $1
       LIMIT 1`,
      [`${hexPrefix}%`],
    );
    if (reqRes.rows.length === 0) return null;
    const ar = reqRes.rows[0];
    if (ar.booking_id) {
      await this.db.query(
        `UPDATE adhoc_requests SET status = 'paid_confirmed', paid_at = COALESCE(paid_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [ar.id],
      );
      return ar.booking_id;
    }

    const bookingId = randomUUID();
    const bookingRef = `CR-${new Date().getFullYear()}-${String(Math.floor(10000 + Math.random() * 90000))}`;
    const lrNumber = `LR-ADH-${String(Math.floor(100000 + Math.random() * 900000))}`;
    const fareMinor = Math.round(Number(ar.customer_final_amount || 0) * 100);
    const origPin = (String(ar.origin_address || '').match(/\b\d{6}\b/) || ['560001'])[0];
    const destPin = (String(ar.destination_address || '').match(/\b\d{6}\b/) || ['560100'])[0];
    const nowTs = new Date();
    const endTs = new Date(nowTs.getTime() + 3 * 60 * 60 * 1000);
    const shareExp = new Date(nowTs.getTime() + 7 * 24 * 60 * 60 * 1000);
    const shareToken = randomUUID().replace(/-/g, '');
    const otpHash = require('crypto').createHash('sha256').update('1234').digest('hex');

    await this.db.query(
      `INSERT INTO bookings (
         id, booking_ref, lr_number, user_id, customer_id,
         hiring_model, vehicle_class, temp_band,
         sla_min_temp_c, sla_max_temp_c, target_setpoint_c,
         origin_city, origin_address, origin_pincode, origin_contact_name, origin_contact_phone,
         pickup_window_start, pickup_window_end,
         destination_city, destination_address, destination_pincode, destination_contact_name, destination_contact_phone,
         status, payment_status, payment_method,
         assigned_vehicle_id, assigned_driver_id, assigned_at,
         delivery_otp_hash, share_token, share_token_expires_at,
         total_distance_km, description,
         fare_base_minor, fare_reefer_surcharge_minor, fare_multistop_minor, fare_tolls_minor,
         fare_gst_minor, fare_total_minor, fare_other_minor, cancellation_fee_minor, refund_amount_minor,
         pickup_date, eway_bill_number
       )
       VALUES (
         $1,$2,$3,$4,$5,
         'ad_hoc_3pl',$6,$7,
         -22,-15,-18,
         $8,$9,$10,'Zoopp Client','9999999999',
         $11,$12,
         $13,$14,$15,'Consignee','9999999999',
         'driver_assigned','paid','phonepe',
         $16,$17,NOW(),
         $18,$19,$20,
         $21,$22,
         $23,0,0,0,
         0,$23,0,0,0,
         $24,$25
       )
       ON CONFLICT DO NOTHING`,
      [
        bookingId,
        bookingRef,
        lrNumber,
        ar.user_id,
        ar.customer_id,
        ar.vehicle_class_id || 'vclass_20ft_sr',
        ar.temp_band_id || 'deep_frozen',
        String(ar.origin_address || 'Origin').split(',')[0],
        ar.origin_address,
        origPin,
        nowTs,
        endTs,
        String(ar.destination_address || 'Destination').split(',')[0],
        ar.destination_address,
        destPin,
        ar.vehicle_id || null,
        ar.driver_id || null,
        otpHash,
        shareToken,
        shareExp,
        Number(ar.total_distance_km || 0),
        ar.cargo_description || 'Ad-Hoc 3PL Cold-Chain Cargo',
        fareMinor,
        ar.pickup_date || nowTs.toISOString().slice(0, 10),
        ar.eway_bill_number || null,
      ],
    );

    await this.db.query(
      `UPDATE adhoc_quotes SET status = 'accepted' WHERE id = $1`,
      [ar.selected_quote_id],
    );
    await this.db.query(
      `UPDATE adhoc_requests SET status = 'paid_confirmed', paid_at = NOW(), booking_id = $1, updated_at = NOW() WHERE id = $2`,
      [bookingId, ar.id],
    );

    return bookingId;
  }

  async verifyPaymentAndConfirm(userId: string, requestId: string, merchantTransactionId: string) {
    const res = await this.db.query(
      `SELECT id, status, booking_id FROM adhoc_requests WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [requestId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Ad-Hoc request not found.');
    }
    if (res.rows[0].status === 'paid_confirmed' && res.rows[0].booking_id) {
      return { success: true, paymentStatus: 'paid', bookingId: res.rows[0].booking_id };
    }

    const pp = await this.phonePeService.syncPaymentStatus(merchantTransactionId);
    if (pp.paymentStatus === 'paid') {
      const hexPrefix = requestId.replace(/-/g, '').slice(0, 14);
      const bookingId = await this.finalizePaidRequestByHexPrefix(hexPrefix);
      return { success: true, paymentStatus: 'paid', bookingId };
    }
    return { success: true, paymentStatus: pp.paymentStatus, bookingId: null };
  }
}
