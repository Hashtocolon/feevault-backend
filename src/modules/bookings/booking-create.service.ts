import {
  BadRequestException, ConflictException, GoneException, Injectable, ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { CargoService } from '../cargo/cargo.service';
import { ComplianceService } from '../compliance/compliance.service';
import { PhonePeService } from './phonepe.service';
import { CreateBookingDto } from './dto/create-booking.dto';

const IST = '+05:30';
const fail = (code: string, message: string, extra: object = {}) =>
  new BadRequestException({ code, message, ...extra });

function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

@Injectable()
export class BookingCreateService {
  constructor(
    private readonly db: DatabaseService,
    private readonly cargo: CargoService,
    private readonly compliance: ComplianceService,
    private readonly phonePe: PhonePeService,
  ) { }

  // all database changes of one booking run in one transaction
  private async tx<T>(fn: (c: any) => Promise<T>): Promise<T> {
    const client = await (this.db as any).getClient();
    try {
      await client.query('BEGIN');
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  private response(b: any, shareUrl?: string, payment?: { merchantTransactionId: string; paymentUrl: string | null }) {
    return {
      bookingId: b.id,
      bookingNumber: b.booking_ref,
      lrNumber: b.lr_number,
      status: b.status,
      ...(shareUrl ? { shareUrl } : {}),
      ...(payment ? { payment } : {}),
      nextScreen: payment?.paymentUrl ? 'payment' : b.status === 'draft' ? 'payment_retry' : 'searching',
    };
  }

  // TODO before launch: send the OTP to the receiver by SMS. Never return it to the app.
  private async sendDeliveryOtp(phone: string, otp: string, bookingRef: string) {
    if (process.env.NODE_ENV === 'development') {
      console.log(`[DEV ONLY] delivery OTP for ${bookingRef} -> ${phone}: ${otp}`);
    }
  }

  async create(userId: string, dto: CreateBookingDto) {
    const secret = process.env.OTP_HASH_SECRET;
    if (!secret) {
      throw new ServiceUnavailableException({ code: 'OTP_SECRET_MISSING', message: 'Server is not configured for delivery OTP.' });
    }

    const cust = await this.db.query(`SELECT id FROM customer_profiles WHERE user_id = $1`, [userId]);
    if (!cust.rows.length) throw fail('NO_CUSTOMER_PROFILE', 'Customer profile not found');
    const customerId = cust.rows[0].id;

    // same request sent again: return the first booking
    const again = await this.db.query(
      `SELECT id, booking_ref, lr_number, status FROM bookings
       WHERE customer_id = $1 AND idempotency_key = $2`,
      [customerId, dto.idempotencyKey],
    );
    if (again.rows.length) return this.response(again.rows[0]);

    // ---- the quote ----
    const tokenHash = createHash('sha256').update(dto.quoteToken).digest('hex');
    const qr = await this.db.query(
      `SELECT * FROM booking_quotes WHERE quote_id = $1 AND quote_token_hash = $2 AND customer_id = $3`,
      [dto.quoteId, tokenHash, customerId],
    );
    const q = qr.rows[0];
    if (!q) throw fail('QUOTE_NOT_FOUND', 'Quote not found. Please get a new quote.');
    if (q.is_used) throw new ConflictException({ code: 'QUOTE_USED', message: 'This quote was already used.' });
    if (new Date(q.expires_at).getTime() <= Date.now()) {
      throw new GoneException({ code: 'QUOTE_EXPIRED', message: 'Your price lock has expired. Please get a new quote.' });
    }

    const hiringModel = dto.hiringModel ?? 'on_call';
    const p = dto.pickup;
    const d = dto.drop;
    if (
      (q.hiring_model && q.hiring_model !== hiringModel) ||
      p.pincode !== q.origin_pincode || d.pincode !== q.destination_pincode
    ) {
      throw fail('QUOTE_MISMATCH', 'The booking does not match the quote. Please get a new quote.');
    }

    // ---- the cargo, checked again (pharma stays blocked) ----
    const check = await this.cargo.checkCargoCompatibility({
      cargoLines: dto.cargoLines,
      tempBandId: q.temp_band_id,
      vehicleClassId: q.vehicle_class_id,
    });
    if (!check.isCompatible) {
      throw fail('CARGO_BLOCKED', 'This cargo cannot be booked as selected.', {
        conflicts: check.conflicts, pharmaGating: check.pharmaGating,
      });
    }
    if (check.segregationStatus === 'cleared_with_conditions' && !dto.acceptedCargoConditions) {
      throw fail('CARGO_CONDITIONS_NOT_ACCEPTED', 'Please accept the cargo conditions to continue.', { warnings: check.warnings });
    }
    if (Math.abs(check.totalWeightKg - Number(q.total_weight_kg)) > 0.01) {
      throw fail('WEIGHT_MISMATCH', 'The cargo weight does not match the quote. Please get a new quote.');
    }

    // ---- settings, pickup time ----
    const st = await this.db.query(`SELECT code, value FROM pricing_settings`);
    const cfg = new Map<string, number>(st.rows.map((r: any) => [r.code, Number(r.value)] as [string, number]));

    if (!isRealDate(p.pickupDate)) throw fail('INVALID_PICKUP_DATE', 'Pickup date is not a real date.');
    const start = new Date(`${p.pickupDate}T${p.windowStart}:00${IST}`);
    const end = new Date(`${p.pickupDate}T${p.windowEnd}:00${IST}`);
    if (!(end > start)) throw fail('INVALID_PICKUP_WINDOW', 'Pickup window end must be after the start.');
    if (start.getTime() < Date.now() + (cfg.get('min_lead_hours') ?? 0) * 3600 * 1000) {
      throw fail('PICKUP_TOO_SOON', 'Please choose a later pickup time.');
    }

    // ---- statutory ----
    const s = dto.statutory;
    if (!isRealDate(s.invoiceDate)) throw fail('INVALID_INVOICE_DATE', 'Invoice date is not a real date.');
    if (new Date(`${s.invoiceDate}T00:00:00.000Z`).getTime() > Date.now() + 24 * 3600 * 1000) {
      throw fail('INVALID_INVOICE_DATE', 'Invoice date cannot be in the future.');
    }

    let ewayNumber: string | null = null;
    let ewayStatus = 'exempt';
    let ewayValidUntil: string | null = null;
    let slipId: string | null = null;

    if (s.ewayBillOption === 'existing') {
      if (!s.ewayBillNumber) throw fail('EWAYBILL_REQUIRED', 'Enter your e-way bill number.');
      const v = await this.compliance.verifyExistingEwayBill({ ewayBillNumber: s.ewayBillNumber }, userId);
      if (!v.isValid) throw fail('EWAYBILL_INVALID', v.message);
      ewayNumber = s.ewayBillNumber;
      ewayStatus = v.portalVerified ? 'verified' : 'unverified';
      ewayValidUntil = v.validUpto;
    } else if (s.ewayBillOption === 'generate') {
      if (!s.ewayBillSlipNumber) throw fail('EWAYBILL_SLIP_REQUIRED', 'Create the e-way bill slip first.');
      const slip = await this.db.query(
        `SELECT id, invoice_number FROM ewaybill_requests
         WHERE slip_number = $1 AND customer_id = $2 AND booking_id IS NULL AND status = 'part_a_slip'`,
        [s.ewayBillSlipNumber, customerId],
      );
      if (!slip.rows.length) throw fail('EWAYBILL_SLIP_NOT_FOUND', 'E-way bill slip not found or already used.');
      if (slip.rows[0].invoice_number !== s.invoiceNumber) {
        throw fail('EWAYBILL_INVOICE_MISMATCH', 'The e-way bill slip was made for a different invoice number.');
      }
      slipId = slip.rows[0].id;
      ewayStatus = 'part_a_slip';
    } else if (s.invoiceValueMinor > (cfg.get('eway_exempt_max_value_minor') ?? 0)) {
      throw fail('EWAYBILL_REQUIRED', 'An e-way bill is needed for this invoice value.');
    }

    let consigneeGstin: string | null = null;
    if (d.consigneeGstin) {
      const g = await this.compliance.verifyConsigneeGstin({ gstin: d.consigneeGstin }, userId);
      if (!g.isValid) throw fail('CONSIGNEE_GSTIN_INVALID', g.message);
      consigneeGstin = g.gstin;
    }

    // ---- cities, temperature, money ----
    const pins = await this.db.query(
      `SELECT pincode, city FROM service_pincodes WHERE pincode = ANY($1::text[])`,
      [[p.pincode, d.pincode]],
    );
    const city = new Map<string, string>(pins.rows.map((r: any) => [r.pincode, r.city] as [string, string]));
    const fallbackCity = (pin: string, addr?: string) => {
      if (city.get(pin)) return city.get(pin)!;
      const parts = String(addr || '').split(',').map((s) => s.trim()).filter(Boolean);
      return parts.length >= 2 ? parts[parts.length - 2] : `PIN-${pin}`;
    };
    const originCity = fallbackCity(p.pincode, p.address);
    const destCity = fallbackCity(d.pincode, d.address);

    const band = await this.db.query(`SELECT min_temp_c, max_temp_c FROM temp_sla_bands WHERE id = $1`, [q.temp_band_id]);
    const minT = Number(band.rows[0].min_temp_c);
    const maxT = Number(band.rows[0].max_temp_c);
    const setpoint = Math.round(((minT + maxT) / 2) * 10) / 10; // middle of the band, operations to confirm

    const lines: any[] = typeof q.line_items_json === 'string' ? JSON.parse(q.line_items_json) : q.line_items_json;
    const amt = (code: string) => lines.filter((l) => l.code === code).reduce((a, l) => a + Number(l.amountMinor), 0);
    const fareBase = amt('base'), fareReefer = amt('reefer'), fareTolls = amt('tolls');
    const fareGst = amt('gst'), fareOther = amt('precooling');
    const total = Number(q.total_amount_minor);
    if (fareBase + fareReefer + fareTolls + fareGst + fareOther !== total) {
      throw new ServiceUnavailableException({ code: 'QUOTE_CORRUPT', message: 'The quote lines do not add up. Please get a new quote.' });
    }

    const eta = q.transit_hours ? new Date(start.getTime() + Number(q.transit_hours) * 3600 * 1000) : null;

    // ---- ids, OTP ----
    const bookingId = randomUUID();
    const otp = String(randomInt(0, 10000)).padStart(4, '0');
    const otpHash = createHmac('sha256', secret).update(`${bookingId}:${otp}`).digest('hex');
    const shareToken = randomBytes(32).toString('hex');
    const shareExpires = new Date(Date.now() + 7 * 24 * 3600 * 1000);

    let bookingRef = '';
    let lrNumber = '';

    try {
      await this.tx(async (c) => {
        // use the quote once. This fails if it was used or expired a moment ago.
        const claim = await c.query(
          `UPDATE booking_quotes SET is_used = true, used_at = NOW(), booking_id = $1
           WHERE id = $2 AND is_used = false AND expires_at > NOW() RETURNING id`,
          [bookingId, q.id],
        );
        if (!claim.rows.length) throw new ConflictException({ code: 'QUOTE_USED', message: 'This quote was already used or has expired.' });

        const seq = String((await c.query(`SELECT nextval('booking_number_seq') AS n`)).rows[0].n).padStart(5, '0');
        const year = new Date().getFullYear();
        bookingRef = `CR-${year}-${seq}`;
        lrNumber = `LR-${year}-${seq}`;

        const row: [string, any, string?][] = [
          ['id', bookingId], ['booking_ref', bookingRef], ['customer_id', customerId], ['user_id', userId],
          ['hiring_model', hiringModel, 'hiring_model_type'], ['contract_id', q.contract_id ?? null],
          ['quote_id', q.quote_id], ['invoice_number', s.invoiceNumber], ['invoice_value_minor', s.invoiceValueMinor],
          ['pickup_date', p.pickupDate], ['time_window', `${p.windowStart} - ${p.windowEnd}`],
          ['vehicle_class', q.vehicle_class_id], ['temp_band', q.temp_band_id, 'temp_band_type'],
          ['sla_min_temp_c', minT], ['sla_max_temp_c', maxT], ['target_setpoint_c', setpoint],
          ['origin_city', originCity], ['origin_address', p.address], ['origin_pincode', p.pincode],
          ['origin_lat', p.latitude], ['origin_lng', p.longitude],
          ['origin_contact_name', p.contactPerson], ['origin_contact_phone', p.contactPhone],
          ['origin_access_instructions', p.accessInstructions ?? null],
          ['pickup_window_start', start], ['pickup_window_end', end],
          ['destination_city', destCity], ['destination_address', d.address],
          ['destination_pincode', d.pincode], ['destination_lat', d.latitude], ['destination_lng', d.longitude],
          ['destination_contact_name', d.consigneeName], ['destination_contact_phone', d.consigneePhone],
          ['destination_gate_dock', d.gateDock ?? null], ['scheduled_delivery_eta', eta],
          ['lr_number', lrNumber], ['eway_bill_number', ewayNumber], ['eway_bill_status', ewayStatus],
          ['eway_bill_valid_until', ewayValidUntil], ['consignee_gstin', consigneeGstin],
          ['delivery_otp_hash', otpHash], ['share_token', shareToken], ['share_token_expires_at', shareExpires],
          ['total_distance_km', q.distance_km],
          ['fare_base_minor', fareBase], ['fare_reefer_surcharge_minor', fareReefer],
          ['fare_tolls_minor', fareTolls], ['fare_gst_minor', fareGst], ['fare_other_minor', fareOther],
          ['fare_total_minor', total], ['fare_lines_json', JSON.stringify(lines), 'jsonb'],
          ['payment_method', dto.payment.terms], ['payment_status', 'pending'],
          ['idempotency_key', dto.idempotencyKey],
        ];
        await c.query(
          `INSERT INTO bookings (${row.map((r) => r[0]).join(', ')}, status)
           VALUES (${row.map((r, i) => `$${i + 1}${r[2] ? '::' + r[2] : ''}`).join(', ')}, 'draft')`,
          row.map((r) => r[1]),
        );

        // stops: A1 pickup, A2 drop
        const addStop = async (n: number, label: string, type: string, a: any[]) =>
          (await c.query(
            `INSERT INTO booking_stops (booking_id, sequence_no, stop_label, stop_type, address, pincode,
               contact_name, contact_phone, gate_dock_number, latitude, longitude, scheduled_arrival)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
            [bookingId, n, label, type, ...a],
          )).rows[0].id as string;
        const pickStop = await addStop(1, 'A1', 'pickup', [p.address, p.pincode, p.contactPerson, p.contactPhone, p.gateDock ?? null, p.latitude, p.longitude, start]);
        const dropStop = await addStop(2, 'A2', 'drop', [d.address, d.pincode, d.consigneeName, d.consigneePhone, d.gateDock ?? null, d.latitude, d.longitude, eta]);

        for (const l of dto.cargoLines) {
          await c.query(
            `INSERT INTO cargo_lines (booking_id, category, description, packaging_type, quantity_cartons,
               weight_kg, declared_value_minor, dietary_flag, allergens, assigned_pickup_stop_id, assigned_drop_stop_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8::dietary_flag_type,$9::text[],$10,$11)`,
            [bookingId, l.category, l.description, l.packagingType, l.quantityCartons, l.weightKg,
              l.declaredValueMinor, l.dietaryFlag, l.allergens, pickStop, dropStop],
          );
        }

        // no plain OTP is stored. Only the keyed hash.
        await c.query(
          `INSERT INTO consignee_otp_verifications (booking_id, share_token, consignee_mobile, otp_hash, expires_at)
           VALUES ($1,$2,$3,$4,$5)`,
          [bookingId, shareToken, d.consigneePhone, otpHash, shareExpires],
        );

        if (slipId) {
          await c.query(
            `UPDATE ewaybill_requests SET booking_id = $1, updated_at = NOW() WHERE id = $2 AND customer_id = $3`,
            [bookingId, slipId, customerId],
          );
        }
      });
    } catch (e: any) {
      // two taps at the same moment: the second one gets the first booking
      if (e?.code === '23505' && String(e?.constraint ?? '').includes('uq_bookings_idem')) {
        const r = await this.db.query(
          `SELECT id, booking_ref, lr_number, status FROM bookings WHERE customer_id = $1 AND idempotency_key = $2`,
          [customerId, dto.idempotencyKey],
        );
        if (r.rows.length) return this.response(r.rows[0]);
      }
      throw e;
    }

    await this.sendDeliveryOtp(d.consigneePhone, otp, bookingRef);

    const base = process.env.PUBLIC_BASE_URL || 'https://zoopp-backend.onrender.com';
    const merchantTransactionId = `TXN_${bookingRef.replace(/[^A-Za-z0-9]/g, '')}_${Date.now()}`;
    await this.db.query(`UPDATE bookings SET merchant_transaction_id = $1 WHERE id = $2`, [
      merchantTransactionId,
      bookingId,
    ]);
    let payment: { merchantTransactionId: string; paymentUrl: string | null } | undefined;
    try {
      payment = await this.phonePe.initiatePayment({
        merchantTransactionId,
        merchantUserId: customerId,
        amountMinor: total,
        mobileNumber: p.contactPhone,
        redirectUrl: `${base}/api/v1/bookings/payment/return/${merchantTransactionId}`,
        callbackUrl: `${base}/api/v1/bookings/payment/callback`,
      });
    } catch {
      return {
        ...this.response({ id: bookingId, booking_ref: bookingRef, lr_number: lrNumber, status: 'draft' }),
        payment: null,
        nextScreen: 'payment_retry',
        message: 'Booking saved, but payment could not be started. Please retry.',
      };
    }

    return this.response(
      { id: bookingId, booking_ref: bookingRef, lr_number: lrNumber, status: 'draft' },
      process.env.PUBLIC_BASE_URL ? `${process.env.PUBLIC_BASE_URL}/api/v1/consignee/portal?token=${shareToken}` : undefined,
      { merchantTransactionId: payment.merchantTransactionId, paymentUrl: payment.paymentUrl },
    );
  }

  async retryPayment(userId: string, bookingId: string) {
    const b = (
      await this.db.query(
        `SELECT b.id, b.booking_ref, b.lr_number, b.status, b.payment_status, b.fare_total_minor
         FROM bookings b
         JOIN customer_profiles cp ON cp.id = b.customer_id
         WHERE b.id = $1 AND cp.user_id = $2
         LIMIT 1`,
        [bookingId, userId],
      )
    ).rows[0];
    if (!b) throw fail('NOT_FOUND', 'Booking not found.');
    if (b.payment_status === 'paid') {
      throw fail('ALREADY_PAID', 'This booking is already paid.');
    }
    if (b.status !== 'draft') {
      throw fail('INVALID_STATUS', 'Only draft bookings can retry payment.');
    }

    const base = process.env.PUBLIC_BASE_URL || 'https://zoopp-backend.onrender.com';
    const merchantTransactionId = `TXN_${b.booking_ref.replace(/[^A-Za-z0-9]/g, '')}_${Date.now()}`;
    await this.db.query(`UPDATE bookings SET merchant_transaction_id = $1 WHERE id = $2`, [
      merchantTransactionId,
      b.id,
    ]);
    const payment = await this.phonePe.initiatePayment({
      merchantTransactionId,
      merchantUserId: userId,
      amountMinor: Number(b.fare_total_minor),
      redirectUrl: `${base}/api/v1/bookings/payment/return/${merchantTransactionId}`,
      callbackUrl: `${base}/api/v1/bookings/payment/callback`,
    });

    return this.response(b, undefined, {
      merchantTransactionId: payment.merchantTransactionId,
      paymentUrl: payment.paymentUrl,
    });
  }
}
