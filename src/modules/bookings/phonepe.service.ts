import { Injectable, Inject, forwardRef, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { DispatchService } from '../dispatch/dispatch.service';

@Injectable()
export class PhonePeService {
  constructor(
    private readonly db: DatabaseService,
    @Inject(forwardRef(() => DispatchService))
    private readonly dispatchService: DispatchService,
  ) {}
  private get merchantId(): string {
    return process.env.PHONEPE_MERCHANT_ID || '';
  }

  private get saltKey(): string {
    return process.env.PHONEPE_SALT_KEY || '';
  }

  private get saltIndex(): string {
    return process.env.PHONEPE_SALT_INDEX || '1';
  }

  private get baseUrl(): string {
    return (process.env.PHONEPE_BASE_URL || 'https://api-preprod.phonepe.com/apis/hermes').replace(/\/$/, '');
  }

  private sign(base64Payload: string, endpoint: string): string {
    const hash = createHash('sha256')
      .update(`${base64Payload}${endpoint}${this.saltKey}`)
      .digest('hex');
    return `${hash}###${this.saltIndex}`;
  }

  async initiatePayment(params: {
    merchantTransactionId: string;
    merchantUserId: string;
    amountMinor: number;
    mobileNumber?: string;
    redirectUrl: string;
    callbackUrl: string;
  }) {
    if (!this.merchantId || !this.saltKey) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_NOT_CONFIGURED',
        message: 'PhonePe gateway credentials are not configured.',
      });
    }

    const payload = {
      merchantId: this.merchantId,
      merchantTransactionId: params.merchantTransactionId,
      merchantUserId: params.merchantUserId,
      amount: params.amountMinor,
      redirectUrl: params.redirectUrl,
      redirectMode: 'REDIRECT',
      callbackUrl: params.callbackUrl,
      mobileNumber: params.mobileNumber,
      paymentInstrument: { type: 'PAY_PAGE' },
    };

    const base64Payload = Buffer.from(JSON.stringify(payload)).toString('base64');
    const xVerify = this.sign(base64Payload, '/pg/v1/pay');

    const res = await fetch(`${this.baseUrl}/pg/v1/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-VERIFY': xVerify,
      },
      body: JSON.stringify({ request: base64Payload }),
    });

    const json: any = await res.json();
    if (!res.ok || !json?.success) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_INIT_FAILED',
        message: json?.message || 'Failed to initiate PhonePe payment.',
        details: json,
      });
    }

    return {
      merchantTransactionId: params.merchantTransactionId,
      paymentUrl: json?.data?.instrumentResponse?.redirectInfo?.url || null,
      raw: json,
    };
  }

  async checkStatus(merchantTransactionId: string) {
    if (!this.merchantId || !this.saltKey) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_NOT_CONFIGURED',
        message: 'PhonePe gateway credentials are not configured.',
      });
    }

    const endpoint = `/pg/v1/status/${this.merchantId}/${merchantTransactionId}`;
    const xVerify = this.sign('', endpoint);

    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-VERIFY': xVerify,
        'X-MERCHANT-ID': this.merchantId,
      },
    });

    return res.json();
  }

  async initiateRefund(params: {
    merchantTransactionId: string;
    originalTransactionId: string;
    merchantUserId: string;
    amountMinor: number;
    callbackUrl: string;
  }) {
    if (!this.merchantId || !this.saltKey) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_NOT_CONFIGURED',
        message: 'PhonePe gateway credentials are not configured.',
      });
    }

    const payload = {
      merchantId: this.merchantId,
      merchantUserId: params.merchantUserId,
      originalTransactionId: params.originalTransactionId,
      merchantTransactionId: params.merchantTransactionId,
      amount: params.amountMinor,
      callbackUrl: params.callbackUrl,
    };

    const base64Payload = Buffer.from(JSON.stringify(payload)).toString('base64');
    const xVerify = this.sign(base64Payload, '/pg/v1/refund');

    const res = await fetch(`${this.baseUrl}/pg/v1/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-VERIFY': xVerify,
      },
      body: JSON.stringify({ request: base64Payload }),
    });

    const json: any = await res.json();
    if (!res.ok || !json?.success) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_REFUND_FAILED',
        message: json?.message || 'Failed to initiate PhonePe refund.',
        details: json,
      });
    }

    return json;
  }

  private extractBookingRef(merchantTransactionId: string): string | null {
    // Format: TXN_CR202600001_1733300000000 -> CR-2026-00001
    const match = /^TXN_([A-Z]{2})(\d{4})(\d+)_/.exec(merchantTransactionId || '');
    if (!match) return null;
    return `${match[1]}-${match[2]}-${match[3]}`;
  }

  async syncPaymentStatus(merchantTransactionId: string) {
    const statusResponse: any = await this.checkStatus(merchantTransactionId);
    const code = statusResponse?.code;
    const paymentStatus =
      code === 'PAYMENT_SUCCESS'
        ? 'paid'
        : code === 'PAYMENT_ERROR' || code === 'PAYMENT_DECLINED'
          ? 'failed'
          : 'pending';

    const bookingRef = this.extractBookingRef(merchantTransactionId);
    const result = {
      merchantTransactionId,
      bookingRef,
      paymentStatus,
      code,
      data: statusResponse?.data || null,
    };

    if (merchantTransactionId.startsWith('MIS_') && paymentStatus === 'paid') {
      const hexPrefix = merchantTransactionId.split('_')[1] || '';
      if (hexPrefix.length >= 8) {
        await this.db.query(
          `UPDATE monthly_mis_invoices
           SET client_status = 'approved',
               approved_at = COALESCE(approved_at, NOW()),
               paid_at = COALESCE(paid_at, NOW())
           WHERE replace(id::text, '-', '') LIKE $1`,
          [`${hexPrefix}%`],
        );
      }
      return result;
    }

    if (merchantTransactionId.startsWith('ADH_')) {
      if (paymentStatus === 'paid') {
        const hexPrefix = merchantTransactionId.split('_')[1] || '';
        if (hexPrefix.length >= 8) {
          const reqRes = await this.db.query(
            `SELECT ar.*, aq.driver_id, aq.vehicle_id, aq.customer_final_amount
             FROM adhoc_requests ar
             LEFT JOIN adhoc_quotes aq ON aq.id = ar.selected_quote_id
             WHERE replace(ar.id::text, '-', '') LIKE $1
             LIMIT 1`,
            [`${hexPrefix}%`],
          );
          const ar = reqRes.rows[0];
          if (ar && !ar.booking_id) {
            const { randomUUID } = require('crypto');
            const bookingId = randomUUID();
            const bookingRef = `CR-${new Date().getFullYear()}-${String(Math.floor(10000 + Math.random() * 90000))}`;
            const lrNumber = `LR-ADH-${String(Math.floor(100000 + Math.random() * 900000))}`;
            const fareMinor = Math.round(Number(ar.customer_final_amount || 0) * 100);
            await this.db.query(
              `INSERT INTO bookings (
                 id, booking_ref, lr_number, user_id, customer_id,
                 hiring_model, status, payment_status,
                 origin_city, destination_city, origin_address, destination_address,
                 total_distance_km, cargo_description, declared_value_inr,
                 assigned_vehicle_id, assigned_driver_id,
                 fare_total_minor, pickup_date, eway_bill_number
               )
               VALUES ($1,$2,$3,$4,$5,'ad_hoc_3pl','confirmed','paid',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
               ON CONFLICT DO NOTHING`,
              [
                bookingId,
                bookingRef,
                lrNumber,
                ar.user_id,
                ar.customer_id,
                String(ar.origin_address || 'Origin').split(',')[0],
                String(ar.destination_address || 'Destination').split(',')[0],
                ar.origin_address,
                ar.destination_address,
                Number(ar.total_distance_km || 0),
                ar.cargo_description || 'Ad-Hoc 3PL Cold-Chain Cargo',
                Number(ar.declared_value_inr || 0),
                ar.vehicle_id || null,
                ar.driver_id || null,
                fareMinor,
                ar.pickup_date || new Date().toISOString().slice(0, 10),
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
          }
        }
      }
      return result;
    }

    if (!bookingRef || paymentStatus === 'pending') return result;

    if (paymentStatus === 'failed') {
      await this.db.query(
        `UPDATE bookings SET payment_status = 'failed', updated_at = NOW()
         WHERE booking_ref = $1 AND payment_status <> 'paid'`,
        [bookingRef],
      );
      return result;
    }

    // paid: check the booking and the amount
    const b = (
      await this.db.query(
        `SELECT id, status, fare_total_minor FROM bookings WHERE booking_ref = $1`,
        [bookingRef],
      )
    ).rows[0];
    if (!b) return result;

    if (Number(statusResponse?.data?.amount) !== Number(b.fare_total_minor)) {
      await this.db.query(
        `UPDATE bookings SET payment_status = 'amount_mismatch', updated_at = NOW() WHERE id = $1 AND payment_status <> 'paid'`,
        [b.id],
      );
      return { ...result, paymentStatus: 'amount_mismatch' };
    }

    // only the first confirmation changes the booking, so a repeated callback does nothing
    const r = await this.db.query(
      `UPDATE bookings SET payment_status = 'paid', status = 'searching', updated_at = NOW()
       WHERE id = $1 AND payment_status <> 'paid' AND status IN ('draft', 'searching') RETURNING id`,
      [b.id],
    );
    if (r.rows.length) {
      await this.dispatchService.startDispatch(b.id);
    } else if (b.status === 'cancelled') {
      // customer cancelled while paying: the money came in, so it must be refunded
      await this.db.query(
        `UPDATE bookings SET payment_status = 'paid', refund_status = 'refund_required',
                refund_amount_minor = fare_total_minor, updated_at = NOW()
         WHERE id = $1 AND payment_status <> 'paid'`,
        [b.id],
      );
    }
    return result;
  }
}
