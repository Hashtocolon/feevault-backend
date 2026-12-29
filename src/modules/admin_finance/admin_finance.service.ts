
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

import { DatabaseService } from '../../database/database.service';
import { PhonePeService } from '../bookings/phonepe.service';

import { CreatePayoutBatchDto } from './dto/create-payout-batch.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';

@Injectable()
export class AdminFinanceService {
  constructor(
    private readonly db: DatabaseService,
    @Inject(forwardRef(() => PhonePeService))
    private readonly phonePeService: PhonePeService,
  ) {}

  async approveCustomerRefund(bookingId: string) {
    const res = await this.db.query(
      `SELECT id, booking_ref, user_id, fare_total_minor, refund_amount_minor, payment_status, refund_status, merchant_transaction_id
       FROM public.bookings
       WHERE id = $1
       LIMIT 1`,
      [bookingId],
    );
    if (!res.rows.length) {
      throw new NotFoundException('Booking not found.');
    }
    const b = res.rows[0];
    if (String(b.payment_status).toLowerCase() === 'refunded' && b.refund_status === 'refunded') {
      return { success: true, alreadyRefunded: true, bookingRef: b.booking_ref };
    }
    const refundMinor = Number(b.refund_amount_minor || b.fare_total_minor || 0);
    if (b.merchant_transaction_id && refundMinor > 0) {
      const base = process.env.API_PUBLIC_URL || process.env.PUBLIC_BASE_URL || 'https://zoopp-backend.onrender.com';
      try {
        await this.phonePeService.initiateRefund({
          merchantTransactionId: `RFD_${String(b.booking_ref || 'BK').replace(/[^A-Za-z0-9]/g, '')}_${Date.now()}`,
          originalTransactionId: b.merchant_transaction_id,
          merchantUserId: b.user_id || b.id,
          amountMinor: refundMinor,
          callbackUrl: `${base}/api/v1/bookings/payment/callback`,
        });
      } catch (err) {
        console.warn('PhonePe refund gateway note:', (err as any)?.message || err);
      }
    }

    await this.db.query(
      `UPDATE public.bookings
       SET refund_status = 'refunded',
           payment_status = 'refunded',
           refund_amount_minor = CASE WHEN COALESCE(refund_amount_minor, 0) > 0 THEN refund_amount_minor ELSE fare_total_minor END,
           updated_at = NOW()
       WHERE id = $1`,
      [bookingId],
    );

    return {
      success: true,
      bookingId,
      bookingRef: b.booking_ref,
      refundStatus: 'refunded',
      paymentStatus: 'refunded',
      refundAmountInr: Number((refundMinor / 100).toFixed(2)),
    };
  }

  // API 5.0 - Customer booking payments (from bookings)
  async getCustomerPayments(page?: string, limit?: string) {
    const pageNum = Math.max(1, Number(page || 1) || 1);
    const limitNum = limit ? Math.min(500, Math.max(1, Number(limit) || 20)) : 500;
    const offset = page ? (pageNum - 1) * limitNum : 0;

    const result = await this.db.query(
      `SELECT
        b.id,
        b.booking_ref,
        b.lr_number,
        b.invoice_number,
        b.hiring_model,
        b.status AS booking_status,
        b.payment_method,
        b.payment_status,
        b.refund_status,
        COALESCE(b.refund_amount_minor, 0) AS refund_amount_minor,
        COALESCE(b.total_distance_km, 0) AS total_distance_km,
        COALESCE(b.fare_base_minor, 0) AS fare_base_minor,
        COALESCE(b.fare_reefer_surcharge_minor, 0) AS fare_reefer_surcharge_minor,
        COALESCE(b.fare_tolls_minor, 0) AS fare_tolls_minor,
        COALESCE(b.fare_other_minor, 0) + COALESCE(b.fare_multistop_minor, 0) AS fare_other_minor,
        COALESCE(b.fare_gst_minor, 0) AS fare_gst_minor,
        COALESCE(b.fare_total_minor, 0) AS fare_total_minor,
        b.fare_lines_json,
        b.created_at,
        COALESCE(NULLIF(cp.company_name, ''), NULLIF(cp.display_name, ''), NULLIF(u.full_name, ''), 'Customer') AS customer_name,
        COALESCE(cp.account_type, 'business') AS customer_type,
        COALESCE(NULLIF(u.phone, ''), cp.billing_phone) AS customer_phone,
        COALESCE(NULLIF(u.email, ''), cp.billing_email) AS customer_email,
        COALESCE(vc.class_name, b.vehicle_class, '—') AS vehicle_class,
        COALESCE(d.full_name, 'Unassigned') AS driver_name
       FROM public.bookings b
       LEFT JOIN public.customer_profiles cp ON cp.id = b.customer_id
       LEFT JOIN public.users u ON u.id = cp.user_id
       LEFT JOIN public.admin_vehicle_classes vc ON vc.id = b.vehicle_class
       LEFT JOIN public.drivers d ON d.id = b.assigned_driver_id
       WHERE COALESCE(b.fare_total_minor, 0) > 0
          OR b.payment_status IS NOT NULL
          OR b.status <> 'draft'
       ORDER BY b.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limitNum, offset],
    );

    return result.rows.map((row: any) => ({
      id: row.id,
      bookingRef: row.booking_ref || '—',
      lrNumber: row.lr_number || '—',
      invoiceNumber: row.invoice_number || '—',
      hiringModel: row.hiring_model || 'ftl',
      bookingStatus: row.booking_status || 'draft',
      paymentMethod: row.payment_method || '—',
      paymentStatus: row.payment_status || 'pending',
      refundStatus: row.refund_status || null,
      refundAmountInr: Number(row.refund_amount_minor || 0) / 100,
      distanceKm: Number(row.total_distance_km || 0),
      baseFreightInr: Number(row.fare_base_minor || 0) / 100,
      reeferSurchargeInr: Number(row.fare_reefer_surcharge_minor || 0) / 100,
      tollsInr: Number(row.fare_tolls_minor || 0) / 100,
      otherChargesInr: Number(row.fare_other_minor || 0) / 100,
      gstInr: Number(row.fare_gst_minor || 0) / 100,
      totalPaidInr: Number(row.fare_total_minor || 0) / 100,
      fareLines: Array.isArray(row.fare_lines_json) ? row.fare_lines_json : [],
      customerName: row.customer_name,
      customerType: row.customer_type,
      customerPhone: row.customer_phone || '—',
      customerEmail: row.customer_email || '—',
      vehicleClass: row.vehicle_class,
      driverName: row.driver_name,
      createdAt: row.created_at,
    }));
  }

  // API 5.1 - Partner settlement runs and trip ledgers (Real trip_settlements)
  async getSettlements() {
    const result = await this.db.query(
      `SELECT
        ts.trip_id AS trip_reference,
        COALESCE(u.full_name, d.full_name, 'Partner') AS partner,
        ts.route,
        COALESCE(ts.gross_earnings_inr, COALESCE(ts.base_freight_inr,0) + COALESCE(ts.reefer_surcharge_inr,0) + COALESCE(ts.approved_tolls_inr,0)) AS gross_freight_inr,
        COALESCE(ts.platform_commission_inr, 0) AS platform_commission_inr,
        COALESCE(ts.tds_inr, 0) AS tds_inr,
        COALESCE(ts.fuel_advance_deducted_inr, 0) AS fuel_advance_deduction_inr,
        COALESCE(ts.detention_compensation_inr, 0) + COALESCE(ts.temp_compliance_bonus_inr, 0) AS approved_detention_bonus_inr,
        COALESCE(ts.net_payable_inr, 0) AS net_payable_inr,
        COALESCE(ts.payout_status, 'SCHEDULED') AS payout_status,
        ts.payout_utr_number,
        ts.completed_at
       FROM public.trip_settlements ts
       LEFT JOIN public.users u ON u.id = COALESCE(ts.driver_user_id, ts.fleet_owner_user_id)
       LEFT JOIN public.drivers d ON d.user_id = COALESCE(ts.driver_user_id, ts.fleet_owner_user_id)
       ORDER BY ts.completed_at DESC NULLS LAST, ts.created_at DESC
       LIMIT 50`,
    );

    return result.rows.map((row: any) => ({
      tripReference: row.trip_reference,
      partner: row.partner,
      route: row.route || '—',
      grossFreightInr: Number(row.gross_freight_inr || 0),
      platformCommissionInr: Number(row.platform_commission_inr || 0),
      tdsInr: Number(row.tds_inr || 0),
      fuelAdvanceDeductionInr: Number(row.fuel_advance_deduction_inr || 0),
      approvedDetentionBonusInr: Number(row.approved_detention_bonus_inr || 0),
      netPayableInr: Number(row.net_payable_inr || 0),
      payoutStatus: row.payout_status,
      utrNumber: row.payout_utr_number || null,
      completedAt: row.completed_at,
    }));
  }

  async generateSettlementPdf(tripId?: string): Promise<Buffer> {
    const rows = await this.getSettlements();
    const filtered = tripId
      ? rows.filter((r: any) => r.tripReference === tripId)
      : rows;
    const inr = (n: number) =>
      `Rs. ${Number(n || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.rect(0, 0, doc.page.width, 86).fill('#0E86A0');
      doc
        .fillColor('#FFFFFF')
        .fontSize(19)
        .font('Helvetica-Bold')
        .text(
          tripId
            ? `ZOOPP ADMIN · SETTLEMENT VOUCHER (${tripId})`
            : 'ZOOPP ADMIN · PARTNER SETTLEMENT LEDGER',
          40,
          26,
        );
      doc
        .fillColor('#E0F2FE')
        .fontSize(10.5)
        .font('Helvetica')
        .text(`Generated: ${new Date().toISOString().slice(0, 10)}   |   Records: ${filtered.length}`, 40, 54);

      doc.y = 108;

      if (filtered.length === 0) {
        doc
          .fillColor('#4B5563')
          .fontSize(12)
          .font('Helvetica')
          .text('No settlement records found.');
      } else {
        for (const row of filtered) {
          if (doc.y > doc.page.height - 140) doc.addPage();
          const top = doc.y;
          doc
            .roundedRect(40, top, doc.page.width - 80, 96, 6)
            .fillAndStroke('#F8FAFC', '#CBD5E1');

          doc
            .fillColor('#0E86A0')
            .fontSize(11)
            .font('Helvetica-Bold')
            .text(`${row.tripReference} · ${row.partner}`, 54, top + 12);
          doc
            .fillColor('#475569')
            .fontSize(9.5)
            .font('Helvetica')
            .text(
              `Status: ${row.payoutStatus}${row.utrNumber ? ` · UTR: ${row.utrNumber}` : ''}`,
              340,
              top + 13,
              { width: doc.page.width - 394, align: 'right' },
            );

          doc
            .fillColor('#334155')
            .fontSize(9.5)
            .font('Helvetica')
            .text(String(row.route || '—'), 54, top + 30, {
              width: doc.page.width - 108,
              ellipsis: true,
              lineBreak: false,
            });

          doc
            .fillColor('#1E293B')
            .fontSize(9.5)
            .font('Helvetica')
            .text(
              `Gross: ${inr(row.grossFreightInr)}  |  Commission: -${inr(row.platformCommissionInr)}  |  TDS: -${inr(row.tdsInr)}`,
              54,
              top + 52,
            );

          doc
            .fillColor('#166534')
            .fontSize(12.5)
            .font('Helvetica-Bold')
            .text(`Net Payable: ${inr(row.netPayableInr)}`, 54, top + 71);

          doc.y = top + 108;
        }
      }

      doc.end();
    });
  }

  // API 5.2 - Create partner payout batch
  async createPayoutBatch(
    dto: CreatePayoutBatchDto,
    adminId: string,
  ) {
    const client = await this.db.getPool().connect();

    try {
      await client.query('BEGIN');

      // Lock eligible settlement rows so they cannot enter
      // two payout batches at the same time.
      const settlementResult = await client.query(
        `SELECT id, partner, net_payable_inr
         FROM admin_finance_settlements
         WHERE payout_status = 'READY_FOR_DISBURSEMENT'
           AND payout_batch_id IS NULL
         FOR UPDATE`,
      );

      const settlements = settlementResult.rows;

      if (settlements.length === 0) {
        throw new BadRequestException(
          'No settlements are ready for disbursement',
        );
      }

      const totalAmount = settlements.reduce(
        (sum: number, row: any) =>
          sum + Number(row.net_payable_inr),
        0,
      );

      const partners = new Set(
        settlements.map((row: any) => row.partner),
      );

      const now = new Date();
      const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
      const batchId = `BATCH-${datePart}-${Date.now()}`;

      const batchResult = await client.query(
        `INSERT INTO admin_finance_payout_batches (
          batch_id,
          settlement_period,
          payout_cycle,
          payout_provider,
          total_partners,
          total_amount_inr,
          status,
          created_by
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        RETURNING id`,
        [
          batchId,
          dto.settlementPeriod,
          dto.payoutCycle,
          dto.payoutProvider,
          partners.size,
          totalAmount,
          'QUEUED_FOR_DISBURSEMENT',
          adminId,
        ],
      );

      const batchUuid = batchResult.rows[0].id;

      await client.query(
        `UPDATE admin_finance_settlements
         SET payout_status = 'QUEUED_FOR_DISBURSEMENT',
             payout_batch_id = $1,
             updated_at = NOW()
         WHERE id = ANY($2::uuid[])`,
        [
          batchUuid,
          settlements.map((row: any) => row.id),
        ],
      );

      await client.query('COMMIT');

      return {
        batchId,
        totalPartners: partners.size,
        totalAmountInr: Number(totalAmount.toFixed(2)),
        status: 'QUEUED_FOR_DISBURSEMENT',
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  // API 5.3 - Trip expense approvals queue (Real trip_expenses)
  async getExpenses() {
    const result = await this.db.query(
      `SELECT
        COALESCE(te.expense_ref, te.id::text) AS expense_id,
        COALESCE(t.trip_ref, te.trip_id::text) AS trip_reference,
        COALESCE(u.full_name, d.full_name, 'Driver') AS driver,
        te.expense_type,
        COALESCE(te.amount_inr, 0) AS amount_inr,
        te.receipt_url,
        COALESCE(te.status, 'PENDING_APPROVAL') AS status,
        te.created_at AS submitted_at
       FROM public.trip_expenses te
       LEFT JOIN public.trips t ON t.id = te.trip_id
       LEFT JOIN public.drivers d ON d.user_id = t.driver_user_id
       LEFT JOIN public.users u ON u.id = t.driver_user_id
       ORDER BY te.created_at DESC
       LIMIT 50`,
    ).catch(() => ({ rows: [] }));

    return result.rows.map((row: any) => ({
      expenseId: row.expense_id,
      tripReference: row.trip_reference,
      driver: row.driver,
      expenseType: row.expense_type || 'Expense',
      amountInr: Number(row.amount_inr || 0),
      receiptUrl: row.receipt_url,
      status: row.status,
      submittedAt: row.submitted_at,
    }));
  }

  // API 5.4 - Approve or reject driver expense (Real trip_expenses)
  async updateExpense(
    expenseId: string,
    dto: UpdateExpenseDto,
    adminId: string,
  ) {
    const existing = await this.db.query(
      `SELECT id, amount_inr, status
       FROM public.trip_expenses
       WHERE expense_ref = $1 OR id::text = $1
       LIMIT 1`,
      [expenseId],
    );

    if (existing.rows.length === 0) {
      throw new NotFoundException('Expense not found');
    }

    const expense = existing.rows[0];
    const nextStatus = dto.status || 'APPROVED';

    await this.db.query(
      `UPDATE public.trip_expenses
       SET status = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [nextStatus, expense.id],
    );

    return {
      success: true,
      status: nextStatus,
      reviewedBy: adminId,
    };
  }
}