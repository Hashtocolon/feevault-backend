import {
  Injectable, BadRequestException, ConflictException, NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { GspProvider } from './gsp.provider';
import {
  VerifyGstinDto, VerifyEwayBillDto, GenerateEwayBillDto,
} from './dto/compliance.dto';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function gstinChecksumOk(gstin: string): boolean {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(gstin[i]);
    if (v < 0) return false;
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36] === gstin[14];
}

function isValidGstin(gstin: string): boolean {
  return GSTIN_REGEX.test(gstin) && gstinChecksumOk(gstin);
}

@Injectable()
export class ComplianceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly gsp: GspProvider,
  ) {}

  private static readonly GST_STATES: Record<string, string> = {
    '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab',
    '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi',
    '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
    '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
    '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam',
    '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha',
    '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra',
    '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala',
    '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar Islands',
    '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
  };

  private async customer(userId: string) {
    const r = await this.db.query(
      `SELECT id, gstin, is_gstin_verified FROM customer_profiles WHERE user_id = $1`,
      [userId],
    );
    if (!r.rows.length) throw new BadRequestException('Customer profile not found');
    return r.rows[0];
  }

  // a booking can be used only by the customer who owns it
  private async ownBooking(bookingId: string, customerId: string) {
    const r = await this.db.query(
      `SELECT id, consignee_gstin, invoice_value_minor, scheduled_delivery_eta
       FROM bookings WHERE id = $1 AND customer_id = $2`,
      [bookingId, customerId],
    );
    if (!r.rows.length) throw new NotFoundException('Booking not found');
    return r.rows[0];
  }

  // ---------- API 1: verify the receiver's GSTIN ----------
  async verifyConsigneeGstin(dto: VerifyGstinDto, userId: string) {
    const gstin = dto.gstin.trim().toUpperCase();
    if (!isValidGstin(gstin)) {
      throw new BadRequestException({
        code: 'INVALID_GSTIN',
        message: 'GSTIN is invalid. Please check the number.',
      });
    }

    const customer = await this.customer(userId);
    if (dto.bookingId) await this.ownBooking(dto.bookingId, customer.id);

    const lookup = await this.gsp.lookupGstin(gstin);
    const isValid = lookup.status === 'Active';
    const stateCode = gstin.slice(0, 2);

    if (isValid && dto.bookingId) {
      await this.db.query(
        `UPDATE bookings SET consignee_gstin = $1, updated_at = NOW()
         WHERE id = $2 AND customer_id = $3`,
        [gstin, dto.bookingId, customer.id],
      );
    }

    return {
      isValid,
      gstin,
      legalName: lookup.legalName,
      tradeName: lookup.tradeName,
      status: lookup.status,
      stateCode,
      stateName: ComplianceService.GST_STATES[stateCode] ?? null,
      portalVerified: lookup.portalVerified,
      isMock: lookup.isMock,
      message: isValid
        ? lookup.portalVerified
          ? 'GSTIN is active.'
          : 'Format and checksum are valid. The GST portal check is not connected yet (test mode).'
        : `This GSTIN is ${lookup.status.toLowerCase()} on the GST portal.`,
    };
  }

  // ---------- API 2: verify an existing e-way bill ----------
  async verifyExistingEwayBill(dto: VerifyEwayBillDto, userId: string) {
    const customer = await this.customer(userId);
    const booking = dto.bookingId
      ? await this.ownBooking(dto.bookingId, customer.id)
      : null;

    const bill = await this.gsp.getEwayBill(dto.ewayBillNumber);
    const validUntil = bill.validUpto ? new Date(bill.validUpto).getTime() : null;
    const expired = validUntil !== null && validUntil <= Date.now();
    const isValid = bill.status === 'active' && !expired;

    const warnings: string[] = [];
    let mismatch = false;

    if (booking) {
      if (booking.consignee_gstin && bill.toGstin !== booking.consignee_gstin) {
        mismatch = true;
        warnings.push('The receiver GSTIN on this bill does not match your booking.');
      }
      if (
        booking.invoice_value_minor != null &&
        Number(booking.invoice_value_minor) !== bill.totalValueMinor
      ) {
        warnings.push('The bill value does not match the invoice value of your booking.');
      }
      if (
        booking.scheduled_delivery_eta && validUntil !== null &&
        validUntil < new Date(booking.scheduled_delivery_eta).getTime()
      ) {
        warnings.push('This bill expires before the expected delivery time.');
      }
    }

    const zoopId = process.env.ZOOP_TRANSPORTER_ID;
    if (zoopId && bill.transporterId !== zoopId) {
      warnings.push(
        `This bill is not assigned to our transporter ID (${zoopId}). Please assign it, or the truck number cannot be added.`,
      );
    }

    if (isValid && booking && !mismatch) {
      await this.db.query(
        `UPDATE bookings
         SET eway_bill_number = $1, eway_bill_status = $2,
             eway_bill_valid_until = $3, updated_at = NOW()
         WHERE id = $4 AND customer_id = $5`,
        [
          dto.ewayBillNumber,
          bill.portalVerified ? 'verified' : 'unverified',
          bill.validUpto,
          dto.bookingId,
          customer.id,
        ],
      );
    }

    return {
      isValid,
      ewayBillNumber: dto.ewayBillNumber,
      status: expired ? 'expired' : bill.status,
      generatedDate: bill.generatedDate,
      validUpto: bill.validUpto,
      fromGstin: bill.fromGstin,
      toGstin: bill.toGstin,
      totalValueMinor: bill.totalValueMinor,
      partBStatus: bill.vehicleNumber ? 'vehicle_updated' : 'pending_vehicle_update',
      warnings,
      portalVerified: bill.portalVerified,
      isMock: bill.isMock,
      message: isValid
        ? bill.portalVerified
          ? 'E-Way Bill is active.'
          : 'TEST MODE: this bill was not checked on the government portal.'
        : 'This e-way bill is not active or has expired.',
    };
  }

  // ---------- API 3: create Part-A (temporary slip) ----------
  async generateEwayBill(dto: GenerateEwayBillDto, userId: string) {
    const customer = await this.customer(userId);

    const consignor = dto.consignorGstin.trim().toUpperCase();
    const consignee = dto.consigneeGstin ? dto.consigneeGstin.trim().toUpperCase() : null;

    if (!isValidGstin(consignor)) {
      throw new BadRequestException({ code: 'INVALID_CONSIGNOR_GSTIN', message: 'Consignor GSTIN is invalid.' });
    }
    if (consignee && !isValidGstin(consignee)) {
      throw new BadRequestException({ code: 'INVALID_CONSIGNEE_GSTIN', message: 'Consignee GSTIN is invalid.' });
    }
    if (!consignee && !dto.consigneeName) {
      throw new BadRequestException({
        code: 'CONSIGNEE_REQUIRED',
        message: 'Send the consignee GSTIN, or the consignee name for an unregistered receiver.',
      });
    }

    // the sender must be the logged-in customer's own GSTIN
    if (!customer.gstin || String(customer.gstin).toUpperCase() !== consignor) {
      throw new BadRequestException({
        code: 'CONSIGNOR_MISMATCH',
        message: 'The consignor GSTIN must be the GSTIN on your account.',
      });
    }
    if (!this.gsp.isMock && !customer.is_gstin_verified) {
      throw new BadRequestException({
        code: 'CONSIGNOR_NOT_VERIFIED',
        message: 'Your GSTIN must be verified before an e-way bill can be created.',
      });
    }

    const date = new Date(`${dto.invoiceDate}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dto.invoiceDate) {
      throw new BadRequestException({ code: 'INVALID_INVOICE_DATE', message: 'Invoice date is not a real date.' });
    }
    if (date.getTime() > Date.now() + 24 * 3600 * 1000) {
      throw new BadRequestException({ code: 'INVALID_INVOICE_DATE', message: 'Invoice date cannot be in the future.' });
    }

    if (dto.bookingId) await this.ownBooking(dto.bookingId, customer.id);

    // same request sent twice: return the first answer
    const same = await this.db.query(
      `SELECT response_json FROM ewaybill_requests
       WHERE customer_id = $1 AND idempotency_key = $2`,
      [customer.id, dto.idempotencyKey],
    );
    if (same.rows.length) return same.rows[0].response_json;

    // same invoice number can not be used twice
    const dup = await this.db.query(
      `SELECT id FROM ewaybill_requests
       WHERE consignor_gstin = $1 AND invoice_number = $2`,
      [consignor, dto.invoiceNumber],
    );
    if (dup.rows.length) {
      throw new ConflictException({
        code: 'DUPLICATE_INVOICE',
        message: 'An e-way bill request already exists for this invoice number.',
      });
    }

    const result = await this.gsp.generatePartA({
      consignorGstin: consignor,
      consigneeGstin: consignee,
      invoiceNumber: dto.invoiceNumber,
      invoiceDate: dto.invoiceDate,
      invoiceValueMinor: dto.invoiceValueMinor,
      fromPincode: dto.fromPincode,
      toPincode: dto.toPincode,
      distanceKm: dto.approximateDistanceKm ?? null,
      items: dto.items,
    });

    const response = {
      success: true,
      status: 'part_a_slip',
      slipNumber: result.slipNumber,
      ewayBillNumber: null,
      validUpto: null,
      isMock: result.isMock,
      provider: result.provider,
      fromGstin: consignor,
      toGstin: consignee ?? 'URP',
      docNumber: dto.invoiceNumber,
      docDate: dto.invoiceDate,
      message:
        'Part-A slip created. The e-way bill number and its validity are issued when the truck number (Part-B) is added at dispatch.' +
        (result.isMock ? ' TEST MODE: this is not a real slip.' : ''),
    };

    try {
      await this.db.query(
        `INSERT INTO ewaybill_requests
           (customer_id, booking_id, idempotency_key, consignor_gstin, consignee_gstin,
            invoice_number, invoice_date, invoice_value_minor, from_pincode, to_pincode,
            distance_km, status, slip_number, provider, is_mock, request_json, response_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          customer.id, dto.bookingId ?? null, dto.idempotencyKey, consignor, consignee,
          dto.invoiceNumber, dto.invoiceDate, dto.invoiceValueMinor, dto.fromPincode,
          dto.toPincode, dto.approximateDistanceKm ?? null, 'part_a_slip',
          result.slipNumber, result.provider, result.isMock,
          JSON.stringify(dto), JSON.stringify(response),
        ],
      );
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new ConflictException({
          code: 'DUPLICATE_REQUEST',
          message: 'This e-way bill request was already submitted.',
        });
      }
      throw err;
    }

    if (dto.bookingId) {
      await this.db.query(
        `UPDATE bookings
         SET invoice_number = $1, invoice_value_minor = $2,
             consignee_gstin = COALESCE($3, consignee_gstin),
             eway_bill_status = 'part_a_slip', updated_at = NOW()
         WHERE id = $4 AND customer_id = $5`,
        [dto.invoiceNumber, dto.invoiceValueMinor, consignee, dto.bookingId, customer.id],
      );
    }

    return response;
  }

  // ---------- Part-B: called by the dispatch code, no route ----------
  // Call this when the driver and the truck are assigned and the trip is dispatched.
  async attachPartB(bookingId: string, vehicleNumber: string) {
    const r = await this.db.query(
      `SELECT id, slip_number, distance_km FROM ewaybill_requests
       WHERE booking_id = $1 AND status = 'part_a_slip'
       ORDER BY created_at DESC LIMIT 1`,
      [bookingId],
    );
    if (!r.rows.length) return null;
    const row = r.rows[0];

    const res = await this.gsp.updatePartB({
      slipNumber: row.slip_number,
      vehicleNumber,
      distanceKm: row.distance_km == null ? null : Number(row.distance_km),
    });

    await this.db.query(
      `UPDATE ewaybill_requests
       SET status = 'generated', eway_bill_number = $1, valid_upto = $2,
           vehicle_number = $3, updated_at = NOW()
       WHERE id = $4`,
      [res.ewayBillNumber, res.validUpto, vehicleNumber, row.id],
    );
    await this.db.query(
      `UPDATE bookings
       SET eway_bill_number = $1, eway_bill_status = 'generated',
           eway_bill_valid_until = $2, updated_at = NOW()
       WHERE id = $3`,
      [res.ewayBillNumber, res.validUpto, bookingId],
    );
    return { ewayBillNumber: res.ewayBillNumber, validUpto: res.validUpto };
  }
}