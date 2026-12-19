import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

import { DatabaseService } from '../../database/database.service';
import { ExportStatementDto } from './dto/export-statement.dto';

@Injectable()
export class StatementsService {
  constructor(private readonly db: DatabaseService) {}

  private getAccessCondition(role: string, userId: string) {
    const normalizedRole = String(role || '').toUpperCase();

    if (normalizedRole === 'DRIVER') {
      return {
        condition: 'driver_user_id = $2',
        params: [userId],
      };
    }

    if (
      normalizedRole === 'FLEET_OWNER' ||
      normalizedRole === 'OWNER_CUM_DRIVER'
    ) {
      return {
        condition: '(driver_user_id = $2 OR fleet_owner_user_id = $2)',
        params: [userId],
      };
    }

    throw new ForbiddenException(
      'Only drivers and fleet owners can access statements',
    );
  }

  private validateMonth(month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) {
      throw new BadRequestException(
        'Month must be in YYYY-MM format',
      );
    }
  }

  private getDeductionExpression() {
    return `
      (
        COALESCE(platform_commission_inr, 0) +
        COALESCE(tds_inr, 0) +
        COALESCE(fuel_advance_deducted_inr, 0) +
        COALESCE(disputed_hold_amount_inr, 0)
      )
    `;
  }

  private getGrossExpression() {
    return `
      (
        COALESCE(base_freight_inr, 0) +
        COALESCE(reefer_surcharge_inr, 0) +
        COALESCE(approved_tolls_inr, 0) +
        COALESCE(approved_expenses_inr, 0) +
        COALESCE(detention_compensation_inr, 0) +
        COALESCE(temp_compliance_bonus_inr, 0)
      )
    `;
  }

  private getNetExpression() {
    return `(${this.getGrossExpression()} - ${this.getDeductionExpression()})`;
  }

  private getStatusCondition(status: string, parameterIndex: number) {
    if (status === 'ALL') {
      return { sql: '', values: [] };
    }

    if (status === 'PROCESSING') {
      return {
        sql: `AND payout_status IN ($${parameterIndex}, $${parameterIndex + 1}, $${parameterIndex + 2})`,
        values: ['INITIATED', 'SCHEDULED', 'PROCESSING'],
      };
    }

    return {
      sql: `AND payout_status = $${parameterIndex}`,
      values: [status],
    };
  }

  async getMonthlyStatements(
    userId: string,
    role: string,
    month: string,
    status = 'ALL',
    page = 1,
    limit = 20,
  ) {
    this.validateMonth(month);

    const allowedStatuses = [
      'ALL',
      'PAID',
      'ON_HOLD',
      'PROCESSING',
    ];

    status = String(status).toUpperCase();

    if (!allowedStatuses.includes(status)) {
      throw new BadRequestException(
        'Status must be ALL, PAID, ON_HOLD or PROCESSING',
      );
    }

    page = Number(page);
    limit = Number(limit);

    if (
      !Number.isInteger(page) ||
      !Number.isInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException(
        'Page must be positive and limit must be between 1 and 100',
      );
    }

    const access = this.getAccessCondition(role, userId);
    const startDate = `${month}-01`;
    const offset = (page - 1) * limit;

    const statusFilter = this.getStatusCondition(status, 3);

    const baseParams = [
  startDate,
  userId,
  ...statusFilter.values,
];

    const filterSql = `
      WHERE completed_at >= $1::date
        AND completed_at < ($1::date + INTERVAL '1 month')
        AND ${access.condition}
        ${statusFilter.sql}
    `;

    const summaryResult = await this.db.query(
      `
      SELECT
        COALESCE(SUM(
          CASE WHEN payout_status = 'PAID'
          THEN ${this.getNetExpression()}
          ELSE 0 END
        ), 0) AS total_net_payout_inr,

        COUNT(*) FILTER (
          WHERE payout_status IN ('PAID', 'ON_HOLD', 'SCHEDULED', 'INITIATED')
        ) AS completed_trips_count,

        COALESCE(SUM(
          CASE WHEN payout_status IN ('ON_HOLD', 'INITIATED', 'SCHEDULED')
          THEN GREATEST(${this.getNetExpression()}, 0)
          ELSE 0 END
        ), 0) AS pending_on_hold_amount_inr,

        COALESCE(SUM(
          CASE WHEN payout_status IN ('PAID', 'ON_HOLD', 'INITIATED', 'SCHEDULED')
          THEN COALESCE(tds_inr, 0)
          ELSE 0 END
        ), 0) AS total_tds_deducted_inr

      FROM trip_settlements
      ${filterSql}
      `,
      baseParams,
    );

    const summary = summaryResult.rows[0];

    const countResult = await this.db.query(
      `
      SELECT COUNT(*) AS total_records
      FROM trip_settlements
      ${filterSql}
      `,
      baseParams,
    );

    const totalRecords = Number(countResult.rows[0].total_records);
    const totalPages = Math.ceil(totalRecords / limit);

    const settlementsResult = await this.db.query(
      `
      SELECT
        settlement_id,
        trip_id,
        completed_at,
        route,
        ${this.getGrossExpression()} AS gross_amount_inr,
        ${this.getDeductionExpression()} AS deductions_inr,
        ${this.getNetExpression()} AS net_amount_inr,
        payout_status,
        payout_utr_number,
        payout_processed_at,
        settlement_pdf_download_url

      FROM trip_settlements
      ${filterSql}
      ORDER BY completed_at DESC
      LIMIT $${baseParams.length + 1}
      OFFSET $${baseParams.length + 2}
      `,
      [...baseParams, limit, offset],
    );

    const settlements = settlementsResult.rows.map((row) => ({
      settlementId: row.settlement_id,
      tripId: row.trip_id,
      completedDate: row.completed_at
        ? new Date(row.completed_at).toISOString().slice(0, 10)
        : null,
      lane: row.route,
      grossAmountInr: Number(row.gross_amount_inr || 0),
      deductionsInr: Number(row.deductions_inr || 0),
      netAmountInr: Number(row.net_amount_inr || 0),
      payoutStatus: row.payout_status,
      utrNumber: row.payout_utr_number,
      payoutDate: row.payout_processed_at,
      voucherPdfUrl: row.settlement_pdf_download_url,
    }));

    const completedTripsCount = Number(
      summary.completed_trips_count || 0,
    );

    const totalNetPayout = Number(
      summary.total_net_payout_inr || 0,
    );

    return {
      success: true,
      data: {
        month,
        summary: {
          totalNetPayoutInr: totalNetPayout,
          completedTripsCount,
          averageTripEarningInr:
            completedTripsCount > 0
              ? Number(
                  (totalNetPayout / completedTripsCount).toFixed(2),
                )
              : 0,
          totalTdsDeductedInr: Number(
            summary.total_tds_deducted_inr || 0,
          ),
          pendingOnHoldAmountInr: Number(
            summary.pending_on_hold_amount_inr || 0,
          ),
        },
        settlements,
        pagination: {
          currentPage: page,
          totalPages,
          totalRecords,
        },
      },
    };
  }

  private getPdfSecret() {
    return process.env.JWT_SECRET || 'zoopp-statement-pdf-secret';
  }

  createPdfDownloadToken(userId: string, role: string, month: string): string {
    const exp = Date.now() + 15 * 60 * 1000;
    const payload = Buffer.from(
      JSON.stringify({userId, role, month, exp}),
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getPdfSecret())
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  verifyPdfDownloadToken(token: string): {
    userId: string;
    role: string;
    month: string;
  } {
    if (!token || !token.includes('.')) {
      throw new UnauthorizedException('Invalid download token');
    }
    const [payload, sig] = token.split('.');
    const expected = crypto
      .createHmac('sha256', this.getPdfSecret())
      .update(payload)
      .digest('base64url');
    if (sig !== expected) {
      throw new UnauthorizedException('Invalid download signature');
    }
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    );
    if (!parsed?.exp || Date.now() > Number(parsed.exp)) {
      throw new UnauthorizedException('Download link expired');
    }
    return {
      userId: String(parsed.userId),
      role: String(parsed.role),
      month: String(parsed.month),
    };
  }

  async generateMonthlyStatementPdf(
    userId: string,
    role: string,
    month: string,
  ): Promise<Buffer> {
    this.validateMonth(month);
    const result = await this.getMonthlyStatements(
      userId,
      role,
      month,
      'ALL',
      1,
      100,
    );
    const {summary, settlements} = result.data;
    const inr = (n: number) =>
      `Rs. ${Number(n || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({margin: 40, size: 'A4'});
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Header Banner
      doc.rect(0, 0, doc.page.width, 92).fill('#FA5B00');
      doc
        .fillColor('#FFFFFF')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('ZOOPP · PARTNER STATEMENT', 40, 26);
      doc
        .fillColor('#FFE6D5')
        .fontSize(11)
        .font('Helvetica')
        .text(`Period: ${month}   |   Generated: ${new Date().toISOString().slice(0, 10)}`, 40, 54);

      doc.y = 112;

      // Summary Box
      doc
        .roundedRect(40, doc.y, doc.page.width - 80, 74, 8)
        .fillAndStroke('#FFF9F5', '#F1E7DF');

      const boxTop = doc.y + 12;
      doc
        .fillColor('#6B7280')
        .fontSize(9)
        .font('Helvetica-Bold')
        .text('TOTAL NET PAYOUT', 56, boxTop)
        .text('COMPLETED TRIPS', 210, boxTop)
        .text('TDS DEDUCTED (194C)', 340, boxTop)
        .text('ON HOLD', 475, boxTop);

      doc
        .fillColor('#111827')
        .fontSize(13)
        .font('Helvetica-Bold')
        .text(inr(summary.totalNetPayoutInr), 56, boxTop + 16)
        .text(String(summary.completedTripsCount), 210, boxTop + 16)
        .text(inr(summary.totalTdsDeductedInr), 340, boxTop + 16)
        .text(inr(summary.pendingOnHoldAmountInr), 475, boxTop + 16);

      doc.y = boxTop + 76;

      // Settlements Section
      doc
        .fillColor('#111827')
        .fontSize(13)
        .font('Helvetica-Bold')
        .text(`Payout Vouchers (${settlements.length})`, 40, doc.y);
      doc.moveDown(0.6);

      if (settlements.length === 0) {
        doc
          .fillColor('#6B7280')
          .fontSize(11)
          .font('Helvetica')
          .text('No settlements recorded for this period.');
      } else {
        for (const item of settlements) {
          if (doc.y > doc.page.height - 130) {
            doc.addPage();
          }
          const cardTop = doc.y;
          doc
            .roundedRect(40, cardTop, doc.page.width - 80, 78, 6)
            .fillAndStroke('#FFFFFF', '#E5E7EB');

          doc
            .fillColor('#FA5B00')
            .fontSize(10.5)
            .font('Helvetica-Bold')
            .text(`${item.tripId}`, 54, cardTop + 10);
          doc
            .fillColor('#6B7280')
            .fontSize(9.5)
            .font('Helvetica')
            .text(
              `${item.completedDate || ''}  ·  Status: ${item.payoutStatus}${item.utrNumber ? `  ·  UTR: ${item.utrNumber}` : ''}`,
              160,
              cardTop + 11,
            );

          doc
            .fillColor('#1F2937')
            .fontSize(9.5)
            .font('Helvetica')
            .text(String(item.lane || '-'), 54, cardTop + 28, {
              width: doc.page.width - 108,
              ellipsis: true,
              lineBreak: false,
            });

          doc
            .fillColor('#4B5563')
            .fontSize(9.5)
            .font('Helvetica')
            .text(
              `Gross: ${inr(item.grossAmountInr)}   |   Deductions: -${inr(item.deductionsInr)}`,
              54,
              cardTop + 49,
            );

          doc
            .fillColor('#166534')
            .fontSize(12)
            .font('Helvetica-Bold')
            .text(`Net: ${inr(item.netAmountInr)}`, 380, cardTop + 47, {
              width: doc.page.width - 434,
              align: 'right',
            });

          doc.y = cardTop + 88;
        }
      }

      doc.end();
    });
  }

  async exportMonthlyStatement(
    userId: string,
    role: string,
    dto: ExportStatementDto,
    baseUrl?: string,
  ) {
    this.validateMonth(dto.month);

    const result = await this.getMonthlyStatements(
      userId,
      role,
      dto.month,
      'ALL',
      1,
      100,
    );

    if (result.data.pagination.totalRecords > 100) {
      throw new BadRequestException(
        'This export contains more than 100 trips. Use CSV pagination or increase the export limit.',
      );
    }

    if (dto.format === 'PDF') {
      const token = this.createPdfDownloadToken(userId, role, dto.month);
      const downloadUrl = baseUrl
        ? `${baseUrl}/api/v1/driver/statements/pdf?token=${encodeURIComponent(token)}`
        : null;
      return {
        success: true,
        message: 'Statement PDF generated.',
        data: {
          month: dto.month,
          format: 'PDF',
          downloadUrl,
          expiresInMinutes: 15,
          totalRecords: result.data.pagination.totalRecords,
          summary: result.data.summary,
          settlements: result.data.settlements,
        },
      };
    }

    return result;
  }
}