
import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

import { DatabaseService } from '../../database/database.service';

import { CreatePayoutBatchDto } from './dto/create-payout-batch.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';

@Injectable()
export class AdminFinanceService {
  constructor(private readonly db: DatabaseService) {}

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

  // API 5.3 - Trip expense approvals queue
  async getExpenses() {
    const result = await this.db.query(
      `SELECT
        expense_id,
        trip_reference,
        driver,
        expense_type,
        amount_inr,
        receipt_url,
        status
       FROM admin_finance_expenses
       ORDER BY created_at DESC`,
    );

    return result.rows.map((row: any) => ({
      expenseId: row.expense_id,
      tripReference: row.trip_reference,
      driver: row.driver,
      expenseType: row.expense_type,
      amountInr: Number(row.amount_inr),
      receiptUrl: row.receipt_url,
      status: row.status,
    }));
  }

  // API 5.4 - Approve or reject driver expense
  async updateExpense(
    expenseId: string,
    dto: UpdateExpenseDto,
    adminId: string,
  ) {
    const existing = await this.db.query(
      `SELECT id, amount_inr, status
       FROM admin_finance_expenses
       WHERE expense_id = $1`,
      [expenseId],
    );

    if (existing.rows.length === 0) {
      throw new NotFoundException('Expense not found');
    }

    const expense = existing.rows[0];

    if (expense.status !== 'PENDING_FINANCE_APPROVAL') {
      throw new BadRequestException(
        'This expense has already been reviewed',
      );
    }

    let approvedAmount: number | null = null;

    if (dto.status === 'APPROVED') {
      approvedAmount =
        dto.approvedAmountInr ?? Number(expense.amount_inr);

      if (approvedAmount > Number(expense.amount_inr)) {
        throw new BadRequestException(
          'Approved amount cannot exceed the submitted expense amount',
        );
      }
    }

    await this.db.query(
      `UPDATE admin_finance_expenses
       SET status = $1,
           approved_amount_inr = $2,
           finance_note = $3,
           reviewed_by = $4,
           reviewed_at = NOW()
       WHERE expense_id = $5`,
      [
        dto.status,
        approvedAmount,
        dto.financeNote ?? null,
        adminId,
        expenseId,
      ],
    );

    return {
      success: true,
      status: dto.status,
    };
  }
}