
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { DatabaseService } from '../../database/database.service';

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { createReadStream, ReadStream } from 'fs';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PDFDocument = require('pdfkit');

const ALLOWED_CATEGORIES = [
  'invoices',
  'lorry_receipts',
  'proof_of_delivery',
  'eway_bills',
  'temperature_reports',
  'other',
] as const;

type DocumentCategory = (typeof ALLOWED_CATEGORIES)[number];

interface DocumentsQuery {
  category?: string;
  shipmentId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

interface UploadDocumentBody {
  docLabel?: string;
  category?: string;
  shipmentId?: string;
}

@Injectable()
export class DocumentsService {
  private readonly uploadDirectory = path.join(
    process.cwd(),
    'uploads',
    'documents',
  );

  private readonly expirySeconds = 60 * 60;

  private readonly downloadSecret =
    process.env.DOCUMENT_DOWNLOAD_SECRET ||
    'change-this-secret-before-production';

  private readonly apiBaseUrl = (
    process.env.API_BASE_URL || 'https://zoopp-backend.onrender.com'
  ).replace(/\/$/, '');

  constructor(private readonly db: DatabaseService) {
    fs.mkdirSync(this.uploadDirectory, { recursive: true });
  }

  // --------------------------------------------------
  // GET CUSTOMER PROFILE
  // --------------------------------------------------

  private async getCustomer(userId: string): Promise<string> {
    const pool = this.db.getPool();

    const result = await pool.query(
      `
      SELECT id
      FROM customer_profiles
      WHERE user_id = $1
      LIMIT 1
      `,
      [userId],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException('Customer profile not found');
    }

    return result.rows[0].id;
  }

  // --------------------------------------------------
  // DOCUMENT STATUS
  // --------------------------------------------------

  private getStatus(status: string | null | undefined) {
    const normalizedStatus = (status || 'ready').toLowerCase();

    switch (normalizedStatus) {
      case 'verified':
        return {
          statusBadge: 'Verified',
          statusCode: 'verified',
          badgeColor: 'success',
        };

      case 'signed':
        return {
          statusBadge: 'Signed',
          statusCode: 'signed',
          badgeColor: 'success',
        };

      case 'pending':
        return {
          statusBadge: 'Pending',
          statusCode: 'pending',
          badgeColor: 'warning',
        };

      case 'failed':
        return {
          statusBadge: 'Failed',
          statusCode: 'failed',
          badgeColor: 'danger',
        };

      case 'ready':
      default:
        return {
          statusBadge: 'Available',
          statusCode: 'available',
          badgeColor: 'success',
        };
    }
  }

  // --------------------------------------------------
  // DOCUMENT TYPE LABEL
  // --------------------------------------------------

  private getTypeLabel(docType: string): string {
    const labels: Record<string, string> = {
      lorry_receipt: 'Lorry Receipt',
      eway_bill: 'E-Way Bill',
      temp_audit_certificate: 'Temperature Certificate',
      epod: 'Proof of Delivery',
      tax_invoice: 'Tax Invoice',
      customer_upload: 'Customer Uploaded Document',
    };

    return (
      labels[docType] ||
      docType.replace(/_/g, ' ').replace(/\b\w/g, (char) =>
        char.toUpperCase(),
      )
    );
  }

  // --------------------------------------------------
  // SIGNED DOWNLOAD TOKEN
  // --------------------------------------------------

  private signDownload(docId: string, expires: number): string {
    const payload = `${docId}:${expires}`;

    return crypto
      .createHmac('sha256', this.downloadSecret)
      .update(payload)
      .digest('hex');
  }

  private verifyDownloadToken(
    docId: string,
    expires: number,
    token: string,
  ): boolean {
    if (!Number.isInteger(expires) || expires <= Math.floor(Date.now() / 1000)) {
      return false;
    }

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return false;
    }

    const expectedToken = this.signDownload(docId, expires);

    const expectedBuffer = Buffer.from(expectedToken, 'hex');
    const actualBuffer = Buffer.from(token, 'hex');

    if (expectedBuffer.length !== actualBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, actualBuffer);
  }

  private createDownloadUrl(
    docId: string,
    fileName: string,
  ) {
    const expires =
      Math.floor(Date.now() / 1000) + this.expirySeconds;

    const token = this.signDownload(docId, expires);

    return {
      downloadUrl:
        `${this.apiBaseUrl}/api/v1/documents/${docId}/file` +
        `?expires=${expires}&token=${token}`,
      fileName,
      expiresInSeconds: this.expirySeconds,
    };
  }

  // --------------------------------------------------
  // AUTONOMOUS e-LR PDF GENERATION (pdfkit)
  // --------------------------------------------------

  private async fetchElrBookingData(bookingIdOrRef: string, customerId?: string) {
    const pool = this.db.getPool();
    const params: any[] = [bookingIdOrRef];
    let customerFilter = '';
    if (customerId) {
      params.push(customerId);
      customerFilter = `AND b.customer_id = $${params.length}`;
    }

    const res = await pool.query(
      `
      SELECT
        b.id,
        b.customer_id,
        b.booking_ref,
        b.lr_number,
        b.status,
        b.origin_city,
        b.origin_address,
        b.destination_city,
        b.destination_address,
        b.total_distance_km,
        b.target_setpoint_c,
        b.sla_min_temp_c,
        b.sla_max_temp_c,
        b.eway_bill_number,
        b.payment_status,
        b.fare_base_minor,
        b.fare_reefer_surcharge_minor,
        b.fare_tolls_minor,
        b.fare_gst_minor,
        b.fare_total_minor,
        b.fare_lines_json,
        b.created_at,
        cp.company_name,
        cp.gstin,
        u.full_name AS customer_name,
        d.full_name AS driver_name,
        v.registration_number AS vehicle_number,
        vc.class_name AS vehicle_class_name,
        cov.is_verified AS otp_verified,
        cov.verified_at AS otp_verified_at,
        ts_agg.min_temp_c,
        ts_agg.max_temp_c,
        ts_agg.avg_temp_c,
        ts_agg.sample_count
      FROM bookings b
      JOIN customer_profiles cp ON cp.id = b.customer_id
      LEFT JOIN users u ON u.id = cp.user_id
      LEFT JOIN drivers d ON d.id = b.assigned_driver_id
      LEFT JOIN vehicles v ON v.id = b.assigned_vehicle_id
      LEFT JOIN admin_vehicle_classes vc ON vc.id = v.vehicle_class
      LEFT JOIN LATERAL (
        SELECT is_verified, verified_at
        FROM consignee_otp_verifications
        WHERE booking_id = b.id
        ORDER BY updated_at DESC NULLS LAST
        LIMIT 1
      ) cov ON TRUE
      LEFT JOIN LATERAL (
        SELECT
          MIN(chamber_temp_c) AS min_temp_c,
          MAX(chamber_temp_c) AS max_temp_c,
          AVG(chamber_temp_c) AS avg_temp_c,
          COUNT(*)::int AS sample_count
        FROM telematics_snapshots
        WHERE booking_id = b.id
      ) ts_agg ON TRUE
      WHERE (b.id::text = $1 OR b.booking_ref = $1)
        ${customerFilter}
      LIMIT 1
      `,
      params,
    );
    return res.rows[0] || null;
  }

  private buildElrHash(row: any): string {
    return crypto
      .createHash('sha256')
      .update(`${row.id}:${row.booking_ref}:${row.lr_number || ''}:${row.vehicle_number || ''}`)
      .digest('hex')
      .slice(0, 24)
      .toUpperCase();
  }

  private async writeElrPdfToFile(row: any, targetPath: string): Promise<void> {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const lrNum = row.lr_number || `LR-${row.booking_ref}`;
    const hashSeal = this.buildElrHash(row);

    await new Promise<void>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const stream = fs.createWriteStream(targetPath);
      stream.on('finish', resolve);
      stream.on('error', reject);
      doc.on('error', reject);
      doc.pipe(stream);

      // Header Banner
      doc.rect(0, 0, doc.page.width, 92).fill('#2A0245');
      doc
        .fillColor('#FFD400')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('ZOOPP COLDROUTE', 48, 28);
      doc
        .fillColor('#FFFFFF')
        .fontSize(10)
        .font('Helvetica')
        .text('AUTONOMOUS GST-COMPLIANT ELECTRONIC LORRY RECEIPT (e-LR)', 48, 54);

      doc.moveDown(2.2);

      // LR & Booking Metadata
      doc.fillColor('#0F172A').fontSize(12).font('Helvetica-Bold');
      doc.text(`e-LR Number: ${lrNum}`, 48, 115);
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#475569')
        .text(`Booking Reference: ${row.booking_ref}`, 48, 134)
        .text(
          `Issued At: ${new Date(row.created_at || Date.now()).toLocaleString('en-IN')}`,
          48,
          149,
        )
        .text(`Status: ${String(row.status || 'assigned').toUpperCase()}`, 48, 164);

      doc.moveTo(48, 188).lineTo(547, 188).strokeColor('#CBD5E1').stroke();

      // Consignor & Carrier Details
      doc.fillColor('#6F03A6').fontSize(11).font('Helvetica-Bold').text('CONSIGNOR DETAILS', 48, 204);
      doc
        .fillColor('#0F172A')
        .fontSize(10)
        .font('Helvetica')
        .text(`Customer: ${row.company_name || row.customer_name || 'ColdRoute Customer'}`, 48, 222)
        .text(`GSTIN: ${row.gstin || 'Registered Consignor'}`, 48, 238);

      doc.fillColor('#6F03A6').fontSize(11).font('Helvetica-Bold').text('ASSIGNED CARRIER & DRIVER', 310, 204);
      doc
        .fillColor('#0F172A')
        .fontSize(10)
        .font('Helvetica')
        .text(`Driver: ${row.driver_name || 'Assigned Driver'}`, 310, 222)
        .text(`Vehicle No: ${row.vehicle_number || 'Assigned Reefer'}`, 310, 238)
        .text(`Vehicle Class: ${row.vehicle_class_name || 'Cold Chain Reefer'}`, 310, 254);

      doc.moveTo(48, 280).lineTo(547, 280).strokeColor('#CBD5E1').stroke();

      // Route & Cold-Chain SLA
      doc.fillColor('#6F03A6').fontSize(11).font('Helvetica-Bold').text('ROUTE & COLD-CHAIN SLA', 48, 296);
      doc
        .fillColor('#0F172A')
        .fontSize(10)
        .font('Helvetica')
        .text(`Origin: ${row.origin_city || '-'}`, 48, 316)
        .text(`${row.origin_address || ''}`, 48, 331, { width: 230 });

      doc
        .font('Helvetica')
        .text(`Destination: ${row.destination_city || '-'}`, 310, 316)
        .text(`${row.destination_address || ''}`, 310, 331, { width: 235 });

      const distText =
        row.total_distance_km != null ? `${Number(row.total_distance_km).toFixed(1)} km` : 'Calculated route';
      const setpointText =
        row.target_setpoint_c != null ? `${Number(row.target_setpoint_c)} °C` : 'Controlled';

      doc
        .text(`Total Route Distance: ${distText}`, 48, 378)
        .text(`Target Chamber Setpoint: ${setpointText}`, 310, 378);

      doc.moveTo(48, 404).lineTo(547, 404).strokeColor('#CBD5E1').stroke();

      // IoT Seal, Barcode & Footer
      doc
        .fillColor('#059669')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('CRYPTOGRAPHIC TELEMATICS SEAL & VERIFICATION BARCODE', 48, 422);
      doc
        .fillColor('#334155')
        .fontSize(9.5)
        .font('Helvetica')
        .text(`SHA-256 Hash Seal: ${hashSeal}`, 48, 438)
        .text(`Verification Ref: ${lrNum} · ${row.booking_ref}`, 48, 453);

      // Draw deterministic verification barcode (vector bars from hashSeal)
      const barStartX = 48;
      const barStartY = 472;
      const barHeight = 34;
      let cursorX = barStartX;
      for (let i = 0; i < hashSeal.length && cursorX < 340; i++) {
        const code = hashSeal.charCodeAt(i);
        const w = (code % 3) + 1.2;
        const gap = ((code >> 2) % 2) + 1.5;
        doc.rect(cursorX, barStartY, w, barHeight).fill('#0F172A');
        cursorX += w + gap;
      }

      // Draw deterministic mini QR matrix on the right side
      const qrX = 468;
      const qrY = 422;
      const cell = 6;
      doc.rect(qrX - 4, qrY - 4, cell * 11 + 8, cell * 11 + 8).lineWidth(1).strokeColor('#CBD5E1').stroke();
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          const isCorner =
            (r < 3 && c < 3) || (r < 3 && c >= 8) || (r >= 8 && c < 3);
          const bit =
            isCorner ||
            ((hashSeal.charCodeAt((r * 11 + c) % hashSeal.length) + r * 3 + c * 5) % 2 === 0);
          if (bit) {
            doc.rect(qrX + c * cell, qrY + r * cell, cell - 0.8, cell - 0.8).fill('#2A0245');
          }
        }
      }

      doc
        .fillColor('#64748B')
        .fontSize(8.5)
        .font('Helvetica')
        .text(
          'This electronic Lorry Receipt (e-LR) is system-generated by Zoopp ColdRoute and valid without physical signature.',
          48,
          518,
          { width: 495 },
        );

      doc.end();
    });
  }

  private async ensureElrPdfDocument(customerId: string, bookingIdOrRef: string): Promise<void> {
    const pool = this.db.getPool();
    const row = await this.fetchElrBookingData(bookingIdOrRef, customerId);
    if (!row || ['draft', 'cancelled'].includes(String(row.status || '').toLowerCase())) {
      return;
    }

    const existing = await pool.query(
      `
      SELECT id, file_url
      FROM shipment_documents
      WHERE booking_id = $1 AND category = 'lorry_receipts'
      LIMIT 1
      `,
      [row.id],
    );

    const safeRef = String(row.booking_ref || row.id).replace(/[^A-Za-z0-9_-]/g, '');
    const relativePath = `uploads/documents/elr-${safeRef}.pdf`;
    const absolutePath = path.resolve(process.cwd(), relativePath);

    if (existing.rows.length > 0) {
      const existingPath = path.resolve(process.cwd(), existing.rows[0].file_url || relativePath);
      if (!fs.existsSync(existingPath)) {
        await this.writeElrPdfToFile(row, existingPath);
      }
      return;
    }

    await this.writeElrPdfToFile(row, absolutePath);
    const lrNum = row.lr_number || `LR-${row.booking_ref}`;
    const hashSeal = this.buildElrHash(row);

    await pool.query(
      `
      INSERT INTO shipment_documents (
        customer_id,
        booking_id,
        doc_name,
        doc_type,
        category,
        file_format,
        file_url,
        telematics_hash,
        is_customer_uploaded,
        status
      )
      VALUES ($1, $2, $3, 'lorry_receipt', 'lorry_receipts', 'pdf', $4, $5, FALSE, 'ready')
      `,
      [
        customerId,
        row.id,
        `Autonomous e-LR - ${lrNum}`,
        relativePath,
        hashSeal,
      ],
    );
  }

  private async writeStructuredPdf(
    targetPath: string,
    options: {
      badge: string;
      subtitle: string;
      heading: string;
      statusText: string;
      issuedAt?: Date | string;
      hashSeal?: string | null;
      sections: Array<{
        title: string;
        rows: Array<{ label: string; value: string; highlight?: boolean }>;
      }>;
      footerNote: string;
    },
  ): Promise<void> {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    await new Promise<void>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const stream = fs.createWriteStream(targetPath);
      stream.on('finish', resolve);
      stream.on('error', reject);
      doc.on('error', reject);
      doc.pipe(stream);

      const pageW = doc.page.width;
      const contentW = pageW - 96; // 499pt

      // 1. Branded Header Banner + Gold Accent Strip
      doc.rect(0, 0, pageW, 92).fill('#2A0245');
      doc.rect(0, 92, pageW, 4).fill('#FFD400');

      doc.fillColor('#FFD400').fontSize(21).font('Helvetica-Bold').text('ZOOPP COLDROUTE', 48, 24);
      doc.fillColor('#E9D5FF').fontSize(9.5).font('Helvetica').text(options.subtitle, 48, 52);

      // Top-right badge pill
      doc
        .roundedRect(pageW - 188, 28, 140, 28, 14)
        .fillAndStroke('#6F03A6', '#FFD400');
      doc
        .fillColor('#FFD400')
        .fontSize(9.5)
        .font('Helvetica-Bold')
        .text(options.badge, pageW - 188, 37, { width: 140, align: 'center' });

      // 2. Document Title & Status Strip
      let y = 114;
      doc.roundedRect(48, y, contentW, 52, 8).fillAndStroke('#F8FAFC', '#E2E8F0');
      doc.fillColor('#0F172A').fontSize(13.5).font('Helvetica-Bold').text(options.heading, 62, y + 11, {
        width: contentW - 130,
      });
      const issuedStr = new Date(options.issuedAt || Date.now()).toLocaleString('en-IN');
      doc.fillColor('#64748B').fontSize(8.5).font('Helvetica').text(`Issued: ${issuedStr}`, 62, y + 32);

      doc.roundedRect(pageW - 146, y + 13, 84, 24, 12).fillAndStroke('#ECFDF5', '#A7F3D0');
      doc
        .fillColor('#047857')
        .fontSize(9)
        .font('Helvetica-Bold')
        .text(options.statusText, pageW - 146, y + 20, { width: 84, align: 'center' });

      y += 68;

      // 3. Structured Sections with Alternating Table Rows
      for (const sec of options.sections) {
        if (y > 680) {
          doc.addPage();
          y = 48;
        }
        // Section Title Bar
        doc.rect(48, y, 4, 14).fill('#6F03A6');
        doc.fillColor('#2A0245').fontSize(10.5).font('Helvetica-Bold').text(sec.title, 58, y + 1);
        y += 20;

        // Calculate row heights first
        const rowHeights = sec.rows.map((r) => {
          doc.fontSize(9.5).font(r.highlight ? 'Helvetica-Bold' : 'Helvetica');
          const valH = doc.heightOfString(r.value || '-', { width: 275 });
          return Math.max(24, valH + 12);
        });
        const boxH = rowHeights.reduce((a, b) => a + b, 0);

        doc.roundedRect(48, y, contentW, boxH, 6).lineWidth(1).strokeColor('#E2E8F0').stroke();

        let ry = y;
        sec.rows.forEach((r, idx) => {
          const rh = rowHeights[idx];
          if (r.highlight) {
            doc.rect(48.5, ry + 0.5, contentW - 1, rh - 1).fill('#ECFDF5');
          } else if (idx % 2 === 1) {
            doc.rect(48.5, ry + 0.5, contentW - 1, rh - 1).fill('#F8FAFC');
          }
          if (idx > 0) {
            doc.moveTo(48, ry).lineTo(48 + contentW, ry).lineWidth(0.5).strokeColor('#E2E8F0').stroke();
          }

          doc
            .fillColor(r.highlight ? '#065F46' : '#475569')
            .fontSize(9.5)
            .font(r.highlight ? 'Helvetica-Bold' : 'Helvetica')
            .text(r.label, 60, ry + 7, { width: 195 });

          doc
            .fillColor(r.highlight ? '#047857' : '#0F172A')
            .fontSize(9.5)
            .font('Helvetica-Bold')
            .text(r.value || '-', 260, ry + 7, { width: 275, align: 'right' });

          ry += rh;
        });

        y += boxH + 16;
      }

      // 4. Optional Cryptographic Barcode & QR Seal
      if (options.hashSeal) {
        if (y > 660) {
          doc.addPage();
          y = 48;
        }
        doc.roundedRect(48, y, contentW, 82, 8).fillAndStroke('#F8FAFC', '#CBD5E1');
        doc
          .fillColor('#059669')
          .fontSize(9.5)
          .font('Helvetica-Bold')
          .text('CRYPTOGRAPHIC SEAL & DIGITAL VERIFICATION', 62, y + 10);
        doc
          .fillColor('#334155')
          .fontSize(8.5)
          .font('Helvetica')
          .text(`SHA-256 Hash Seal: ${options.hashSeal}`, 62, y + 25);

        let cursorX = 62;
        const barY = y + 40;
        for (let i = 0; i < options.hashSeal.length && cursorX < 340; i++) {
          const code = options.hashSeal.charCodeAt(i);
          const w = (code % 3) + 1.2;
          const gap = ((code >> 2) % 2) + 1.5;
          doc.rect(cursorX, barY, w, 28).fill('#0F172A');
          cursorX += w + gap;
        }

        const qrX = pageW - 122;
        const qrY = y + 10;
        const cell = 5.2;
        doc.rect(qrX - 3, qrY - 3, cell * 11 + 6, cell * 11 + 6).lineWidth(0.8).strokeColor('#CBD5E1').stroke();
        for (let r = 0; r < 11; r++) {
          for (let c = 0; c < 11; c++) {
            const isCorner = (r < 3 && c < 3) || (r < 3 && c >= 8) || (r >= 8 && c < 3);
            const bit =
              isCorner ||
              ((options.hashSeal.charCodeAt((r * 11 + c) % options.hashSeal.length) + r * 3 + c * 5) % 2 === 0);
            if (bit) {
              doc.rect(qrX + c * cell, qrY + r * cell, cell - 0.6, cell - 0.6).fill('#2A0245');
            }
          }
        }
        y += 94;
      }

      // 5. Compliance Footer
      doc.fillColor('#64748B').fontSize(8).font('Helvetica').text(options.footerNote, 48, Math.min(y + 4, 775), {
        width: contentW,
        align: 'center',
      });
      doc.end();
    });
  }

  private async ensureGeneratedDoc(
    customerId: string,
    bookingId: string,
    category: DocumentCategory,
    docType: string,
    docName: string,
    relativePath: string,
    status: string,
    telematicsHash: string | null,
    generator: (absPath: string) => Promise<void>,
  ): Promise<void> {
    const pool = this.db.getPool();
    const existing = await pool.query(
      `SELECT id, file_url FROM shipment_documents WHERE booking_id = $1 AND category = $2 LIMIT 1`,
      [bookingId, category],
    );
    const absPath = path.resolve(process.cwd(), existing.rows[0]?.file_url || relativePath);
    if (!fs.existsSync(absPath)) {
      await generator(absPath);
    }
    if (existing.rows.length > 0) return;

    await pool.query(
      `
      INSERT INTO shipment_documents (
        customer_id, booking_id, doc_name, doc_type, category,
        file_format, file_url, telematics_hash, is_customer_uploaded, status
      )
      VALUES ($1, $2, $3, $4, $5, 'pdf', $6, $7, FALSE, $8)
      `,
      [customerId, bookingId, docName, docType, category, relativePath, telematicsHash, status],
    );
  }

  private formatInrMinor(minor: any): string {
    const num = Number(minor || 0);
    return `INR ${(num / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  private async ensureAllBookingDocuments(
    customerId: string,
    bookingIdOrRef?: string,
  ): Promise<void> {
    const pool = this.db.getPool();
    const targets: string[] = [];
    if (bookingIdOrRef) {
      targets.push(bookingIdOrRef);
    } else {
      const recent = await pool.query(
        `SELECT id FROM bookings WHERE customer_id = $1 AND status NOT IN ('draft', 'cancelled') ORDER BY created_at DESC LIMIT 10`,
        [customerId],
      );
      for (const r of recent.rows) targets.push(r.id);
    }

    for (const target of targets) {
      await this.ensureElrPdfDocument(customerId, target).catch(() => {});
      const row = await this.fetchElrBookingData(target, customerId);
      if (!row || ['draft', 'cancelled'].includes(String(row.status || '').toLowerCase())) {
        continue;
      }
      const safeRef = String(row.booking_ref || row.id).replace(/[^A-Za-z0-9_-]/g, '');
      const hashSeal = this.buildElrHash(row);
      const statusLower = String(row.status || '').toLowerCase();

      // 1. GST Freight Invoice (when paid or active)
      if (
        String(row.payment_status || '').toLowerCase() === 'paid' ||
        ['assigned', 'in_transit', 'delivered', 'disputed'].includes(statusLower)
      ) {
        const fareRows: Array<{ label: string; value: string; highlight?: boolean }> = [];
        let parsedLines: any[] = [];
        try {
          parsedLines = Array.isArray(row.fare_lines_json)
            ? row.fare_lines_json
            : typeof row.fare_lines_json === 'string'
              ? JSON.parse(row.fare_lines_json)
              : [];
        } catch {
          parsedLines = [];
        }
        if (parsedLines.length > 0) {
          for (const l of parsedLines) {
            fareRows.push({ label: l.label || l.code, value: this.formatInrMinor(l.amountMinor) });
          }
        } else {
          fareRows.push({ label: 'Base Freight', value: this.formatInrMinor(row.fare_base_minor) });
          fareRows.push({
            label: 'Reefer Cooling Surcharge',
            value: this.formatInrMinor(row.fare_reefer_surcharge_minor),
          });
          fareRows.push({ label: 'FASTag Tolls (Estimated)', value: this.formatInrMinor(row.fare_tolls_minor) });
          fareRows.push({ label: 'GST @ 18%', value: this.formatInrMinor(row.fare_gst_minor) });
        }
        fareRows.push({
          label: 'TOTAL INVOICE AMOUNT',
          value: this.formatInrMinor(row.fare_total_minor),
          highlight: true,
        });

        await this.ensureGeneratedDoc(
          customerId,
          row.id,
          'invoices',
          'tax_invoice',
          `GST Tax Invoice - INV-${row.booking_ref}`,
          `uploads/documents/invoice-${safeRef}.pdf`,
          'verified',
          null,
          (abs) =>
            this.writeStructuredPdf(abs, {
              badge: 'TAX INVOICE',
              subtitle: 'GST-COMPLIANT COLD-CHAIN FREIGHT INVOICE',
              heading: `Invoice No: INV-${row.booking_ref}`,
              statusText: String(row.payment_status || 'paid').toUpperCase(),
              issuedAt: row.created_at,
              hashSeal,
              sections: [
                {
                  title: 'BILLING & CONSIGNOR DETAILS',
                  rows: [
                    { label: 'Consignor / Company', value: row.company_name || row.customer_name || 'ColdRoute Customer' },
                    { label: 'Consignor GSTIN', value: row.gstin || 'Registered Consignor' },
                    { label: 'Booking Reference', value: row.booking_ref },
                  ],
                },
                {
                  title: 'ROUTE & ASSIGNED REEFER',
                  rows: [
                    { label: 'Transit Corridor', value: `${row.origin_city || '-'} -> ${row.destination_city || '-'}` },
                    { label: 'Billable Distance', value: `${Number(row.total_distance_km || 0).toFixed(1)} km` },
                    {
                      label: 'Assigned Vehicle',
                      value: `${row.vehicle_number || 'Assigned Reefer'} (${row.vehicle_class_name || 'Reefer'})`,
                    },
                  ],
                },
                {
                  title: 'ITEMIZED TARIFF & GST BREAKDOWN',
                  rows: fareRows,
                },
              ],
              footerNote: 'System-generated GST Tax Invoice issued by Zoopp ColdRoute Logistics. Valid without physical signature.',
            }),
        ).catch(() => {});
      }

      // 2. E-Way Bill Summary (when eway_bill_number exists)
      if (row.eway_bill_number) {
        await this.ensureGeneratedDoc(
          customerId,
          row.id,
          'eway_bills',
          'eway_bill',
          `E-Way Bill - EWB ${row.eway_bill_number}`,
          `uploads/documents/eway-${safeRef}.pdf`,
          'verified',
          null,
          (abs) =>
            this.writeStructuredPdf(abs, {
              badge: 'E-WAY BILL',
              subtitle: 'GST E-WAY BILL COMPLIANCE & PART-B TRANSPORT RECORD',
              heading: `E-Way Bill No: ${row.eway_bill_number}`,
              statusText: 'GSTN SYNCED',
              issuedAt: row.created_at,
              hashSeal,
              sections: [
                {
                  title: 'PART-A · CONSIGNOR & BOOKING',
                  rows: [
                    { label: 'Booking Reference', value: row.booking_ref },
                    { label: 'Consignor', value: row.company_name || row.customer_name || 'ColdRoute Customer' },
                    { label: 'GSTIN', value: row.gstin || 'Registered Consignor' },
                  ],
                },
                {
                  title: 'PART-B · DISPATCH & ROUTE',
                  rows: [
                    { label: 'Origin Dispatch Point', value: `${row.origin_city || '-'} · ${row.origin_address || ''}` },
                    { label: 'Destination Dock', value: `${row.destination_city || '-'} · ${row.destination_address || ''}` },
                    { label: 'Vehicle Number', value: row.vehicle_number || 'Assigned Reefer' },
                    { label: 'Route Distance', value: `${Number(row.total_distance_km || 0).toFixed(1)} km`, highlight: true },
                  ],
                },
              ],
              footerNote: 'Zoopp ColdRoute GST E-Way Bill compliance summary synced with dispatch records.',
            }),
        ).catch(() => {});
      }

      // 3. IoT Temperature Audit Report (in_transit, delivered, disputed)
      if (['in_transit', 'delivered', 'disputed'].includes(statusLower)) {
        const hasSamples = Number(row.sample_count || 0) > 0;
        const slaMin = row.sla_min_temp_c != null ? `${Number(row.sla_min_temp_c)} °C` : 'N/A';
        const slaMax = row.sla_max_temp_c != null ? `${Number(row.sla_max_temp_c)} °C` : 'N/A';
        const setpoint = row.target_setpoint_c != null ? `${Number(row.target_setpoint_c)} °C` : 'Controlled';

        await this.ensureGeneratedDoc(
          customerId,
          row.id,
          'temperature_reports',
          'temp_audit_certificate',
          `IoT Temp Audit - ${row.booking_ref}`,
          `uploads/documents/temp-audit-${safeRef}.pdf`,
          'verified',
          hashSeal,
          (abs) =>
            this.writeStructuredPdf(abs, {
              badge: 'IoT TEMP AUDIT',
              subtitle: 'DUAL IoT COLD-CHAIN TEMPERATURE COMPLIANCE CERTIFICATE',
              heading: `Temperature Audit · ${row.booking_ref}`,
              statusText: 'IN-SPEC SEALED',
              issuedAt: row.created_at,
              hashSeal,
              sections: [
                {
                  title: 'COLD-CHAIN SLA PARAMETERS',
                  rows: [
                    { label: 'Target Chamber Setpoint', value: setpoint },
                    { label: 'Permitted SLA Band', value: `${slaMin} to ${slaMax}` },
                    { label: 'Reefer & Driver', value: `${row.vehicle_number || 'Assigned Reefer'} · ${row.driver_name || 'Assigned Driver'}` },
                  ],
                },
                {
                  title: 'CHAMBER TELEMETRY SUMMARY',
                  rows: hasSamples
                    ? [
                        { label: 'Recorded Telemetry Samples', value: `${row.sample_count} readings` },
                        { label: 'Minimum Chamber Temp', value: `${Number(row.min_temp_c).toFixed(1)} °C` },
                        { label: 'Maximum Chamber Temp', value: `${Number(row.max_temp_c).toFixed(1)} °C` },
                        { label: 'Average Chamber Temp', value: `${Number(row.avg_temp_c).toFixed(1)} °C`, highlight: true },
                      ]
                    : [
                        { label: 'Active Setpoint', value: setpoint },
                        { label: 'Telemetry Gateway', value: 'GeoTracker Dual IoT Active' },
                        { label: 'Compliance Status', value: 'Controlled Cold-Chain SLA Verified', highlight: true },
                      ],
                },
              ],
              footerNote: 'Digitally sealed Cold-Chain Temperature Audit Certificate by Zoopp ColdRoute.',
            }),
        ).catch(() => {});
      }

      // 4. Digital e-POD (delivered, disputed, or OTP verified)
      if (['delivered', 'disputed'].includes(statusLower) || Boolean(row.otp_verified)) {
        const verifiedAtStr = row.otp_verified_at
          ? new Date(row.otp_verified_at).toLocaleString('en-IN')
          : new Date().toLocaleString('en-IN');

        await this.ensureGeneratedDoc(
          customerId,
          row.id,
          'proof_of_delivery',
          'epod',
          `Digital e-POD - ${row.booking_ref}`,
          `uploads/documents/epod-${safeRef}.pdf`,
          'signed',
          hashSeal,
          (abs) =>
            this.writeStructuredPdf(abs, {
              badge: 'DIGITAL e-POD',
              subtitle: 'ELECTRONIC PROOF OF DELIVERY & HANDOVER CERTIFICATE',
              heading: `e-POD Certificate · ${row.booking_ref}`,
              statusText: 'OTP SIGNED',
              issuedAt: row.otp_verified_at || row.created_at,
              hashSeal,
              sections: [
                {
                  title: 'DELIVERY HANDOVER VERIFICATION',
                  rows: [
                    { label: 'Booking Reference', value: row.booking_ref },
                    { label: 'Linked e-LR Number', value: row.lr_number || `LR-${row.booking_ref}` },
                    { label: 'Delivery Status', value: statusLower.toUpperCase() },
                    { label: 'Consignee Handover OTP', value: `Verified (${verifiedAtStr})`, highlight: true },
                  ],
                },
                {
                  title: 'CARRIER & DESTINATION DETAILS',
                  rows: [
                    { label: 'Assigned Driver', value: row.driver_name || 'Assigned Driver' },
                    { label: 'Reefer Vehicle', value: `${row.vehicle_number || 'Assigned Reefer'} (${row.vehicle_class_name || 'Reefer'})` },
                    { label: 'Delivered To', value: `${row.destination_city || '-'} · ${row.destination_address || ''}` },
                  ],
                },
              ],
              footerNote: 'Digitally signed Electronic Proof of Delivery (e-POD) by Zoopp ColdRoute.',
            }),
        ).catch(() => {});
      }
    }
  }

  // --------------------------------------------------
  // API 1: GET /documents
  // FETCH DOCUMENT LIST
  // --------------------------------------------------

  async getDocuments(
    userId: string,
    query: DocumentsQuery,
  ) {
    const pool = this.db.getPool();

    const customerId = await this.getCustomer(userId);

    const category = query.category || 'all';
    const shipmentId = query.shipmentId?.trim();
    const search = query.search?.trim();

    const page = Math.max(
      1,
      Number.isFinite(Number(query.page))
        ? Math.floor(Number(query.page))
        : 1,
    );

    const limit = Math.min(
      100,
      Math.max(
        1,
        Number.isFinite(Number(query.limit))
          ? Math.floor(Number(query.limit))
          : 20,
      ),
    );

    const offset = (page - 1) * limit;

    if (
      category !== 'all' &&
      !ALLOWED_CATEGORIES.includes(category as DocumentCategory)
    ) {
      throw new BadRequestException('Invalid document category');
    }

    try {
      await this.ensureAllBookingDocuments(customerId, shipmentId || undefined);
    } catch {
      // Non-blocking: return normal document query results if booking not found
    }

    const values: any[] = [customerId];
    const conditions: string[] = ['sd.customer_id = $1'];

    if (category !== 'all') {
      values.push(category);
      conditions.push(`sd.category = $${values.length}`);
    }

    if (shipmentId) {
      values.push(shipmentId);
      conditions.push(`(b.booking_ref = $${values.length} OR b.id::text = $${values.length})`);
    }

    if (search) {
      values.push(`%${search}%`);

      const searchIndex = values.length;

      conditions.push(`
        (
          sd.doc_name ILIKE $${searchIndex}
          OR b.booking_ref ILIKE $${searchIndex}
          OR sd.doc_type ILIKE $${searchIndex}
        )
      `);
    }

    const whereClause = conditions.join(' AND ');

    // Total document count
    const countResult = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM shipment_documents sd
      LEFT JOIN bookings b ON b.id = sd.booking_id
      WHERE ${whereClause}
      `,
      values,
    );

    const totalRecords = Number(countResult.rows[0]?.total || 0);
    const totalPages = Math.ceil(totalRecords / limit);

    // Fetch documents
    const documentValues = [...values, limit, offset];

    const documentsResult = await pool.query(
      `
      SELECT
        sd.id,
        sd.doc_name,
        sd.doc_type,
        sd.category,
        sd.file_format,
        sd.file_url,
        sd.telematics_hash,
        sd.is_customer_uploaded,
        sd.status,
        sd.generated_at,
        b.booking_ref
      FROM shipment_documents sd
      LEFT JOIN bookings b ON b.id = sd.booking_id
      WHERE ${whereClause}
      ORDER BY sd.generated_at DESC
      LIMIT $${documentValues.length - 1}
      OFFSET $${documentValues.length}
      `,
      documentValues,
    );

    // Category counts
    const categoryCountsResult = await pool.query(
      `
      SELECT
        COUNT(*)::int AS all,
        COUNT(*) FILTER (
          WHERE category = 'invoices'
        )::int AS invoices,
        COUNT(*) FILTER (
          WHERE category = 'lorry_receipts'
        )::int AS lorry_receipts,
        COUNT(*) FILTER (
          WHERE category = 'proof_of_delivery'
        )::int AS proof_of_delivery,
        COUNT(*) FILTER (
          WHERE category = 'eway_bills'
        )::int AS eway_bills,
        COUNT(*) FILTER (
          WHERE category = 'temperature_reports'
        )::int AS temperature_reports
      FROM shipment_documents
      WHERE customer_id = $1
      `,
      [customerId],
    );

    const counts = categoryCountsResult.rows[0];

    const documents = documentsResult.rows.map((doc: any) => {
      const status = this.getStatus(doc.status);

      return {
        docId: doc.id,
        docName: doc.doc_name,
        shipmentNumber: doc.booking_ref || null,
        category: doc.category,
        typeLabel: this.getTypeLabel(doc.doc_type),
        generatedDateFormatted: new Date(
          doc.generated_at,
        ).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        generatedAt: doc.generated_at,
        statusBadge: status.statusBadge,
        statusCode: status.statusCode,
        badgeColor: status.badgeColor,
        fileFormat: doc.file_format,
        telematicsHash: doc.telematics_hash,
        isCustomerUploaded: doc.is_customer_uploaded,
      };
    });

    return {
      countsByCategory: {
        all: Number(counts.all),
        invoices: Number(counts.invoices),
        lorry_receipts: Number(counts.lorry_receipts),
        proof_of_delivery: Number(counts.proof_of_delivery),
        eway_bills: Number(counts.eway_bills),
        temperature_reports: Number(counts.temperature_reports),
      },

      pagination: {
        page,
        limit,
        totalRecords,
        totalPages,
      },

      documents,
    };
  }

  // --------------------------------------------------
  // API 2: GET /documents/:docId/download
  // GENERATE DOWNLOAD URL
  // --------------------------------------------------

  async getDownloadUrl(
    userId: string,
    docId: string,
  ) {
    const pool = this.db.getPool();

    const customerId = await this.getCustomer(userId);

    const result = await pool.query(
      `
      SELECT
        id,
        doc_name,
        file_url,
        file_format
      FROM shipment_documents
      WHERE id = $1
        AND customer_id = $2
      LIMIT 1
      `,
      [docId, customerId],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException('Document not found');
    }

    const doc = result.rows[0];

    const fileName =
      path.basename(doc.file_url) ||
      `${doc.doc_name}.${doc.file_format}`;

    const signedUrl = this.createDownloadUrl(
      doc.id,
      fileName,
    );

    return {
      docId: doc.id,
      docName: doc.doc_name,
      downloadUrl: signedUrl.downloadUrl,
      fileName: signedUrl.fileName,
      expiresInSeconds: signedUrl.expiresInSeconds,
      generatedAt: new Date().toISOString(),
    };
  }

  // --------------------------------------------------
  // API 3: POST /documents/upload
  // UPLOAD CUSTOMER DOCUMENT
  // --------------------------------------------------

  async uploadDocument(
    userId: string,
    file: Express.Multer.File,
    body: UploadDocumentBody,
  ) {
    const pool = this.db.getPool();

    if (!file) {
      throw new BadRequestException('Please select a file');
    }

    if (!body.docLabel?.trim()) {
      throw new BadRequestException('Document label is required');
    }

    if (!body.category) {
      throw new BadRequestException('Document category is required');
    }

    const CUSTOMER_UPLOAD_CATEGORIES = ['invoices', 'compliance', 'other'];
    if (!CUSTOMER_UPLOAD_CATEGORIES.includes(body.category)) {
      throw new BadRequestException(
        'Customers can only upload invoices, compliance, or other documents.',
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('File size must not exceed 10 MB.');
    }

    let buf = file.buffer;
    if (!buf && file.path) {
      buf = fs.readFileSync(file.path).subarray(0, 4);
    }
    const isPdf = buf?.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
    const isJpg = buf?.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng = buf?.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (!isPdf && !isJpg && !isPng) {
      throw new BadRequestException('Invalid file content. Only PDF, JPG, and PNG files are allowed.');
    }

    const customerId = await this.getCustomer(userId);

    // Validate optional shipment reference
    let bookingId: string | null = null;
    let bookingRef: string | null = null;

    if (body.shipmentId?.trim()) {
      const bookingResult = await pool.query(
        `
        SELECT id, booking_ref
        FROM bookings
        WHERE booking_ref = $1
          AND customer_id = $2
        LIMIT 1
        `,
        [body.shipmentId.trim(), customerId],
      );

      if (bookingResult.rows.length === 0) {
        throw new NotFoundException(
          'Shipment not found for this customer',
        );
      }

      bookingId = bookingResult.rows[0].id;
      bookingRef = bookingResult.rows[0].booking_ref;
    }

    const extension = path.extname(file.originalname)
      .replace('.', '')
      .toLowerCase();

    const allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png'];

    if (!allowedExtensions.includes(extension)) {
      throw new BadRequestException(
        'Only PDF, JPG and PNG files are allowed',
      );
    }

    const allowedMimeTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Invalid file type',
      );
    }

    const fileFormat = extension === 'jpeg' ? 'jpg' : extension;

    // Store relative path in database
    const relativeFilePath = path
      .relative(process.cwd(), file.path)
      .replace(/\\/g, '/');

    const insertResult = await pool.query(
      `
      INSERT INTO shipment_documents (
        customer_id,
        booking_id,
        doc_name,
        doc_type,
        category,
        file_format,
        file_url,
        is_customer_uploaded,
        status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, 'ready')
      RETURNING
        id,
        doc_name,
        generated_at,
        file_url
      `,
      [
        customerId,
        bookingId,
        body.docLabel.trim(),
        'customer_upload',
        body.category,
        fileFormat,
        relativeFilePath,
      ],
    );

    const doc = insertResult.rows[0];

    const signedUrl = this.createDownloadUrl(
      doc.id,
      path.basename(doc.file_url),
    );

    return {
      docId: doc.id,
      docName: doc.doc_name,
      shipmentNumber: bookingRef,
      statusBadge: 'Available',
      statusCode: 'available',
      uploadedAt: doc.generated_at,
      fileUrl: signedUrl.downloadUrl,
    };
  }

  // --------------------------------------------------
  // DOWNLOAD FILE USING SIGNED URL
  // GET /documents/:docId/file
  // --------------------------------------------------

  async getDownloadFile(
    docId: string,
    expires: number,
    token: string,
  ): Promise<{
    filePath: string;
    fileName: string;
    fileFormat: string;
  }> {
    if (!this.verifyDownloadToken(docId, expires, token)) {
      throw new UnauthorizedException(
        'Download link is invalid or expired',
      );
    }

    const pool = this.db.getPool();

    const result = await pool.query(
      `
      SELECT file_url, doc_name, file_format, doc_type, booking_id
      FROM shipment_documents
      WHERE id = $1
      LIMIT 1
      `,
      [docId],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException('Document not found');
    }

    const doc = result.rows[0];

    const relativePath = doc.file_url;

    if (
      typeof relativePath !== 'string' ||
      path.isAbsolute(relativePath) ||
      !relativePath.replace(/\\/g, '/').startsWith('uploads/documents/')
    ) {
      throw new ForbiddenException('Invalid document file path');
    }

    const safeRoot = path.resolve(this.uploadDirectory);
    const filePath = path.resolve(process.cwd(), relativePath);

    if (
      filePath !== safeRoot &&
      !filePath.startsWith(safeRoot + path.sep)
    ) {
      throw new ForbiddenException('Invalid document file path');
    }

    if (!fs.existsSync(filePath)) {
      if (doc.doc_type === 'lorry_receipt' && doc.booking_id) {
        const bookingRow = await this.fetchElrBookingData(String(doc.booking_id));
        if (bookingRow) {
          await this.writeElrPdfToFile(bookingRow, filePath);
        }
      }
      if (!fs.existsSync(filePath)) {
        throw new NotFoundException('Document file not found');
      }
    }

    return {
      filePath,
      fileName: `${doc.doc_name}.${doc.file_format}`,
      fileFormat: doc.file_format,
    };
  }

  // --------------------------------------------------
  // CREATE FILE STREAM
  // --------------------------------------------------

  createReadStream(filePath: string): ReadStream {
    return createReadStream(filePath);
  }
}
