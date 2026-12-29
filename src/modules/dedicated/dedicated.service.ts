import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHmac, randomUUID } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { PhonePeService } from '../bookings/phonepe.service';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PDFDocument = require('pdfkit');

const DEDICATED_RATE_CARDS: Record<
  string,
  {
    label: string;
    monthlyMinRent: number;
    includedKmPerMonth: number;
    extraKmRate: number;
    dailyShiftHours: number;
    otRatePerHour: number;
    haltingRatePerHour: number;
  }
> = {
  vclass_tata_407: {
    label: 'Tata 407 Mini Reefer (14 ft)',
    monthlyMinRent: 85000,
    includedKmPerMonth: 3000,
    extraKmRate: 25,
    dailyShiftHours: 12,
    otRatePerHour: 300,
    haltingRatePerHour: 300,
  },
  vclass_eicher_17ft: {
    label: 'Eicher 17 ft Reefer',
    monthlyMinRent: 95000,
    includedKmPerMonth: 3000,
    extraKmRate: 28,
    dailyShiftHours: 12,
    otRatePerHour: 300,
    haltingRatePerHour: 300,
  },
  vclass_20ft_sr: {
    label: '20 ft Single-Temp Reefer',
    monthlyMinRent: 110000,
    includedKmPerMonth: 3000,
    extraKmRate: 32,
    dailyShiftHours: 12,
    otRatePerHour: 350,
    haltingRatePerHour: 350,
  },
  vclass_976a1dab: {
    label: '24 ft Multi-Temp Heavy Reefer',
    monthlyMinRent: 130000,
    includedKmPerMonth: 3000,
    extraKmRate: 35,
    dailyShiftHours: 12,
    otRatePerHour: 350,
    haltingRatePerHour: 350,
  },
};

@Injectable()
export class DedicatedService {
  constructor(
    private readonly db: DatabaseService,
    @Inject(forwardRef(() => PhonePeService))
    private readonly phonePeService: PhonePeService,
  ) {}

  getRateCard(vehicleClassId = 'vclass_tata_407', contractDuration = 'annual') {
    const base = DEDICATED_RATE_CARDS[vehicleClassId] || DEDICATED_RATE_CARDS.vclass_tata_407;
    const isAnnual = String(contractDuration).toLowerCase() === 'annual';
    return {
      success: true,
      data: {
        vehicleClassId,
        vehicleLabel: base.label,
        contractDuration: isAnnual ? 'annual' : 'monthly',
        contractDurationLabel: isAnnual ? '1-Year Annual Contract' : 'Monthly Contract',
        monthlyMinRent: base.monthlyMinRent,
        includedKmPerMonth: base.includedKmPerMonth,
        extraKmRate: base.extraKmRate,
        dailyShiftHours: base.dailyShiftHours,
        otRatePerHour: base.otRatePerHour,
        haltingRatePerHour: base.haltingRatePerHour,
        fastagNote: 'Actual FASTag highway tolls synced & added in Monthly MIS',
        billingNote:
          'Minimum monthly rent applies even if truck runs 0 – 3,000 km. Monthly MIS sent for your approval before final bill.',
      },
    };
  }

  async createContract(
    userId: string,
    body: {
      customerId?: string;
      vendorId?: string;
      assignedVehicleId?: string;
      assignedDriverId?: string;
      contractDuration?: 'monthly' | 'annual';
      vehicleClassId?: string;
      tempBandId?: string;
      originAddress?: string;
      destinationAddress?: string;
      monthlyMinRent?: number;
      includedKmPerMonth?: number;
      extraKmRate?: number;
      dailyShiftHours?: number;
      otRatePerHour?: number;
      haltingRatePerHour?: number;
      startDate?: string;
      endDate?: string;
    },
  ) {
    let customerId = body.customerId;
    if (!customerId) {
      const cp = await this.db.query(
        `SELECT id, account_type, entity_type FROM customer_profiles WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      if (cp.rows.length === 0) {
        throw new BadRequestException('Customer profile not found');
      }
      if (
        String(cp.rows[0].account_type || '').toLowerCase() === 'individual' ||
        String(cp.rows[0].entity_type || '').toLowerCase() === 'individual'
      ) {
        throw new ForbiddenException(
          'Dedicated contracts are only available for Business accounts',
        );
      }
      customerId = cp.rows[0].id;
    }

    let vendorId = body.vendorId || null;
    if (!vendorId) {
      const vp = await this.db.query(
        `SELECT id, vendor_type FROM vendor_profiles WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      if (vp.rows.length > 0) {
        if (vp.rows[0].vendor_type === '3pl_agent') {
          throw new ForbiddenException(
            'Dedicated contracts are only for Fleet Owners or Owner-Cum-Drivers',
          );
        }
        vendorId = vp.rows[0].id;
      }
    }

    const duration = body.contractDuration === 'monthly' ? 'monthly' : 'annual';
    const card = this.getRateCard(body.vehicleClassId, duration).data;
    const startDate = body.startDate || new Date().toISOString().slice(0, 10);
    let endDate = body.endDate;
    if (!endDate) {
      const d = new Date(`${startDate}T00:00:00Z`);
      if (duration === 'monthly') {
        d.setUTCMonth(d.getUTCMonth() + 1);
      } else {
        d.setUTCFullYear(d.getUTCFullYear() + 1);
      }
      endDate = d.toISOString().slice(0, 10);
    }

    const initialStatus = vendorId ? 'active' : 'pending_assignment';

    const res = await this.db.query(
      `INSERT INTO dedicated_contracts (
         customer_id,
         vendor_id,
         assigned_vehicle_id,
         assigned_driver_id,
         contract_duration,
         vehicle_class_id,
         temp_band_id,
         origin_address,
         destination_address,
         monthly_min_rent,
         included_km_per_month,
         extra_km_rate,
         daily_shift_hours,
         ot_rate_per_hour,
         halting_rate_per_hour,
         start_date,
         end_date,
         status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING *`,
      [
        customerId,
        vendorId,
        body.assignedVehicleId || null,
        body.assignedDriverId || null,
        duration,
        body.vehicleClassId || null,
        body.tempBandId || null,
        body.originAddress?.trim() || null,
        body.destinationAddress?.trim() || null,
        Number(body.monthlyMinRent ?? card.monthlyMinRent),
        body.includedKmPerMonth ?? card.includedKmPerMonth,
        Number(body.extraKmRate ?? card.extraKmRate),
        body.dailyShiftHours ?? card.dailyShiftHours,
        Number(body.otRatePerHour ?? card.otRatePerHour),
        Number(body.haltingRatePerHour ?? card.haltingRatePerHour),
        startDate,
        endDate,
        initialStatus,
      ],
    );

    return { success: true, data: res.rows[0] };
  }

  async listContracts(userId: string) {
    const res = await this.db.query(
      `SELECT
         dc.*,
         v.registration_number AS vehicle_number,
         COALESCE(v.vehicle_class_label, v.vehicle_class, dc.vehicle_class_id) AS vehicle_class,
         d.full_name AS driver_name,
         d.mobile_number AS driver_phone,
         d.hygiene_grade AS driver_hygiene_grade,
         d.average_rating AS driver_rating,
         d.trips_completed AS driver_trips_completed,
         d.avatar_url AS driver_photo_url,
         cp.company_name AS customer_name,
         COALESCE((
           SELECT SUM(dl.total_km)::int
           FROM daily_duty_logs dl
           WHERE dl.contract_id = dc.id
             AND to_char(dl.log_date, 'YYYY-MM') = to_char(NOW(), 'YYYY-MM')
         ), 0) AS current_month_km,
         COALESCE((
           SELECT SUM(dl.ot_hours)::numeric(10,2)
           FROM daily_duty_logs dl
           WHERE dl.contract_id = dc.id
             AND to_char(dl.log_date, 'YYYY-MM') = to_char(NOW(), 'YYYY-MM')
         ), 0) AS current_month_ot_hours,
         COALESCE((
           SELECT SUM(dl.halting_hours)::numeric(10,2)
           FROM daily_duty_logs dl
           WHERE dl.contract_id = dc.id
             AND to_char(dl.log_date, 'YYYY-MM') = to_char(NOW(), 'YYYY-MM')
         ), 0) AS current_month_halting_hours,
         COALESCE((
           SELECT SUM(ft.toll_amount)::numeric(12,2)
           FROM fastag_toll_transactions ft
           WHERE ft.contract_id = dc.id
             AND to_char(ft.crossed_at, 'YYYY-MM') = to_char(NOW(), 'YYYY-MM')
         ), 0) AS current_month_tolls
       FROM dedicated_contracts dc
       LEFT JOIN vehicles v ON v.id = dc.assigned_vehicle_id
       LEFT JOIN drivers d ON d.id = dc.assigned_driver_id
       LEFT JOIN customer_profiles cp ON cp.id = dc.customer_id
       LEFT JOIN vendor_profiles vp ON vp.id = dc.vendor_id
       WHERE vp.user_id = $1 OR cp.user_id = $1 OR d.user_id = $1
       ORDER BY dc.created_at DESC`,
      [userId],
    );
    return { success: true, data: res.rows };
  }

  async logDailyDuty(
    userId: string,
    body: {
      contractId?: string;
      bookingId?: string;
      vehicleId: string;
      driverId?: string;
      logDate?: string;
      startKm: number;
      endKm: number;
      dutyHours?: number;
      haltingHours?: number;
      isReplacement?: boolean;
      replacementNote?: string;
    },
  ) {
    if (!body.contractId && !body.bookingId) {
      throw new BadRequestException('contractId or bookingId is required');
    }
    const startKm = Number(body.startKm);
    const endKm = Number(body.endKm);
    if (endKm <= startKm) {
      throw new BadRequestException('endKm must be greater than startKm');
    }

    let driverId = body.driverId;
    if (!driverId) {
      const drv = await this.db.query(
        `SELECT id FROM drivers WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      if (drv.rows.length === 0) {
        throw new BadRequestException('driverId is required');
      }
      driverId = drv.rows[0].id;
    }

    let shiftLimit = 12;
    if (body.contractId) {
      const ctr = await this.db.query(
        `SELECT daily_shift_hours FROM dedicated_contracts WHERE id = $1 LIMIT 1`,
        [body.contractId],
      );
      if (ctr.rows.length > 0 && ctr.rows[0].daily_shift_hours) {
        shiftLimit = Number(ctr.rows[0].daily_shift_hours);
      }
    }

    const dutyHours = Number(body.dutyHours ?? 0);
    const otHours = body.contractId
      ? Math.max(0, Number((dutyHours - shiftLimit).toFixed(2)))
      : 0;
    const haltingHours = Number(body.haltingHours ?? 0);

    const res = await this.db.query(
      `INSERT INTO daily_duty_logs (
         contract_id,
         booking_id,
         vehicle_id,
         driver_id,
         log_date,
         start_km,
         end_km,
         duty_hours,
         ot_hours,
         halting_hours,
         is_replacement,
         replacement_note
       )
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        body.contractId || null,
        body.bookingId || null,
        body.vehicleId,
        driverId,
        body.logDate || null,
        startKm,
        endKm,
        dutyHours,
        otHours,
        haltingHours,
        Boolean(body.isReplacement),
        body.replacementNote?.trim() || null,
      ],
    );

    return { success: true, data: res.rows[0] };
  }

  async listDutyLogs(contractId: string) {
    const res = await this.db.query(
      `SELECT dl.*, v.registration_number AS vehicle_number, d.full_name AS driver_name
       FROM daily_duty_logs dl
       LEFT JOIN vehicles v ON v.id = dl.vehicle_id
       LEFT JOIN drivers d ON d.id = dl.driver_id
       WHERE dl.contract_id = $1
       ORDER BY dl.log_date DESC, dl.created_at DESC`,
      [contractId],
    );
    return { success: true, data: res.rows };
  }

  async syncFastagTolls(body: {
    vehicleId: string;
    contractId?: string;
    bookingId?: string;
    transactions: Array<{
      tollPlazaName: string;
      tollAmount: number;
      crossedAt: string;
      externalTxnId: string;
    }>;
  }) {
    let inserted = 0;
    for (const tx of body.transactions || []) {
      const r = await this.db.query(
        `INSERT INTO fastag_toll_transactions (
           vehicle_id, contract_id, booking_id, toll_plaza_name, toll_amount, crossed_at, external_txn_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (external_txn_id) DO NOTHING
         RETURNING id`,
        [
          body.vehicleId,
          body.contractId || null,
          body.bookingId || null,
          tx.tollPlazaName,
          Number(tx.tollAmount),
          tx.crossedAt,
          tx.externalTxnId,
        ],
      );
      if (r.rows.length > 0) inserted++;
    }
    return { success: true, inserted };
  }

  async listFastagTolls(contractId: string) {
    const res = await this.db.query(
      `SELECT * FROM fastag_toll_transactions
       WHERE contract_id = $1
       ORDER BY crossed_at DESC`,
      [contractId],
    );
    return { success: true, data: res.rows };
  }

  async generateMonthlyMis(body: {
    contractId: string;
    billingMonth: string; // YYYY-MM
    isMilkGta?: boolean;
  }) {
    const ctrRes = await this.db.query(
      `SELECT * FROM dedicated_contracts WHERE id = $1 LIMIT 1`,
      [body.contractId],
    );
    if (ctrRes.rows.length === 0) {
      throw new NotFoundException('Dedicated contract not found');
    }
    const ctr = ctrRes.rows[0];

    const logAgg = await this.db.query(
      `SELECT
         COALESCE(SUM(total_km), 0)::int AS total_km,
         COALESCE(SUM(ot_hours), 0)::numeric(10,2) AS ot_hours,
         COALESCE(SUM(halting_hours), 0)::numeric(10,2) AS halting_hours
       FROM daily_duty_logs
       WHERE contract_id = $1
         AND to_char(log_date, 'YYYY-MM') = $2`,
      [body.contractId, body.billingMonth],
    );

    const tollAgg = await this.db.query(
      `SELECT COALESCE(SUM(toll_amount), 0)::numeric(12,2) AS total_tolls
       FROM fastag_toll_transactions
       WHERE contract_id = $1
         AND to_char(crossed_at, 'YYYY-MM') = $2`,
      [body.contractId, body.billingMonth],
    );

    const totalKmRun = Number(logAgg.rows[0]?.total_km || 0);
    const includedKm = Number(ctr.included_km_per_month || 3000);
    const extraKm = Math.max(0, totalKmRun - includedKm);

    const baseRent = Number(ctr.monthly_min_rent);
    const extraKmAmount = Number((extraKm * Number(ctr.extra_km_rate)).toFixed(2));
    const otAmount = Number(
      (Number(logAgg.rows[0]?.ot_hours || 0) * Number(ctr.ot_rate_per_hour)).toFixed(2),
    );
    const haltingAmount = Number(
      (Number(logAgg.rows[0]?.halting_hours || 0) * Number(ctr.halting_rate_per_hour)).toFixed(2),
    );
    const fastagTollTotal = Number(tollAgg.rows[0]?.total_tolls || 0);
    const totalBillAmount = Number(
      (baseRent + extraKmAmount + otAmount + haltingAmount + fastagTollTotal).toFixed(2),
    );

    const res = await this.db.query(
      `INSERT INTO monthly_mis_invoices (
         contract_id, billing_month, total_km_run, extra_km,
         base_rent, extra_km_amount, ot_amount, halting_amount,
         fastag_toll_total, total_bill_amount, is_milk_gta, client_status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending')
       RETURNING *`,
      [
        body.contractId,
        body.billingMonth,
        totalKmRun,
        extraKm,
        baseRent,
        extraKmAmount,
        otAmount,
        haltingAmount,
        fastagTollTotal,
        totalBillAmount,
        Boolean(body.isMilkGta),
      ],
    );

    return { success: true, data: res.rows[0] };
  }

  async approveMis(
    misId: string,
    body: { decision: 'approved' | 'disputed' },
  ) {
    if (body.decision !== 'approved' && body.decision !== 'disputed') {
      throw new BadRequestException('decision must be approved or disputed');
    }
    const res = await this.db.query(
      `UPDATE monthly_mis_invoices
       SET client_status = $2,
           approved_at = CASE WHEN $2 = 'approved' THEN NOW() ELSE NULL END
       WHERE id = $1
       RETURNING *`,
      [misId, body.decision],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('MIS invoice not found');
    }
    return { success: true, data: res.rows[0] };
  }

  async listMisInvoices(userId: string) {
    const res = await this.db.query(
      `SELECT
         m.*,
         dc.contract_duration,
         dc.included_km_per_month,
         dc.extra_km_rate,
         dc.daily_shift_hours,
         dc.ot_rate_per_hour,
         dc.halting_rate_per_hour,
         dc.origin_address,
         dc.destination_address,
         cp.company_name AS customer_name,
         cp.gstin AS customer_gstin,
         v.registration_number AS vehicle_number
       FROM monthly_mis_invoices m
       JOIN dedicated_contracts dc ON dc.id = m.contract_id
       LEFT JOIN customer_profiles cp ON cp.id = dc.customer_id
       LEFT JOIN vendor_profiles vp ON vp.id = dc.vendor_id
       LEFT JOIN vehicles v ON v.id = dc.assigned_vehicle_id
       WHERE cp.user_id = $1 OR vp.user_id = $1
       ORDER BY m.billing_month DESC, m.created_at DESC`,
      [userId],
    );
    return { success: true, data: res.rows };
  }

  async initiateMisPayment(userId: string, misId: string) {
    const res = await this.db.query(
      `SELECT m.*, u.mobile_number
       FROM monthly_mis_invoices m
       JOIN dedicated_contracts dc ON dc.id = m.contract_id
       JOIN customer_profiles cp ON cp.id = dc.customer_id
       JOIN users u ON u.id = cp.user_id
       WHERE m.id = $1 AND cp.user_id = $2
       LIMIT 1`,
      [misId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Monthly MIS invoice not found');
    }
    const mis = res.rows[0];
    if (mis.paid_at) {
      return {
        success: true,
        alreadyPaid: true,
        paymentStatus: 'paid',
        invoice: mis,
      };
    }

    await this.db.query(
      `UPDATE monthly_mis_invoices
       SET client_status = 'approved',
           approved_at = COALESCE(approved_at, NOW())
       WHERE id = $1`,
      [misId],
    );

    const amountMinor = Math.max(100, Math.round(Number(mis.total_bill_amount) * 100));
    const merchantTransactionId = `MIS_${misId.replace(/-/g, '').slice(0, 14)}_${Date.now()}`;
    const apiPublicUrl = (process.env.API_PUBLIC_URL || 'https://feevault-backend.onrender.com').replace(/\/$/, '');

    const payment = await this.phonePeService.initiatePayment({
      merchantTransactionId,
      merchantUserId: userId,
      amountMinor,
      mobileNumber: mis.mobile_number || undefined,
      redirectUrl: `${apiPublicUrl}/api/v1/bookings/payment/return/${merchantTransactionId}`,
      callbackUrl: `${apiPublicUrl}/api/v1/bookings/payment/callback`,
    });

    return {
      success: true,
      misId,
      merchantTransactionId,
      paymentUrl: payment.paymentUrl,
      totalBillAmount: Number(mis.total_bill_amount),
    };
  }

  async getMisPaymentStatus(userId: string, misId: string, merchantTransactionId: string) {
    const res = await this.db.query(
      `SELECT m.*
       FROM monthly_mis_invoices m
       JOIN dedicated_contracts dc ON dc.id = m.contract_id
       JOIN customer_profiles cp ON cp.id = dc.customer_id
       WHERE m.id = $1 AND cp.user_id = $2
       LIMIT 1`,
      [misId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Monthly MIS invoice not found');
    }
    const mis = res.rows[0];
    if (mis.paid_at) {
      return { success: true, paymentStatus: 'paid', invoice: mis };
    }

    const pp = await this.phonePeService.syncPaymentStatus(merchantTransactionId);
    if (pp.paymentStatus === 'paid') {
      const upd = await this.db.query(
        `UPDATE monthly_mis_invoices
         SET client_status = 'approved',
             approved_at = COALESCE(approved_at, NOW()),
             paid_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [misId],
      );
      return { success: true, paymentStatus: 'paid', invoice: upd.rows[0] };
    }
    return { success: true, paymentStatus: pp.paymentStatus, invoice: mis };
  }

  async getMisBillHtml(userId: string, misId: string) {
    const res = await this.db.query(
      `SELECT
         m.*,
         dc.contract_duration,
         dc.included_km_per_month,
         dc.extra_km_rate,
         dc.daily_shift_hours,
         dc.ot_rate_per_hour,
         dc.halting_rate_per_hour,
         dc.origin_address,
         dc.destination_address,
         cp.company_name AS customer_name,
         cp.gstin AS customer_gstin,
         v.registration_number AS vehicle_number
       FROM monthly_mis_invoices m
       JOIN dedicated_contracts dc ON dc.id = m.contract_id
       LEFT JOIN customer_profiles cp ON cp.id = dc.customer_id
       LEFT JOIN vendor_profiles vp ON vp.id = dc.vendor_id
       LEFT JOIN vehicles v ON v.id = dc.assigned_vehicle_id
       WHERE m.id = $1 AND (cp.user_id = $2 OR vp.user_id = $2)
       LIMIT 1`,
      [misId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('MIS invoice not found');
    }
    const r = res.rows[0];
    const fmt = (n: any) =>
      Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const html = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; color: #1E1B18; margin: 0; padding: 20px; background: #fff; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #6F03A6; padding-bottom: 14px; margin-bottom: 18px; }
  .brand { font-size: 24px; font-weight: 900; color: #6F03A6; }
  .sub { font-size: 12px; color: #64748B; margin-top: 2px; }
  .badge { background: ${r.client_status === 'approved' ? '#DCFCE7' : '#FEF3C7'}; color: ${r.client_status === 'approved' ? '#15803D' : '#B45309'}; padding: 5px 10px; border-radius: 12px; font-size: 11px; font-weight: 800; text-transform: uppercase; }
  .meta { background: #F7F3FA; border-radius: 10px; padding: 12px 14px; margin-bottom: 18px; font-size: 13px; line-height: 1.6; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
  th { background: #6F03A6; color: #fff; text-align: left; padding: 10px 8px; font-size: 12px; }
  td { border-bottom: 1px solid #E2E8F0; padding: 10px 8px; }
  .right { text-align: right; font-weight: 700; }
  .total-row td { background: #F5ECFC; font-size: 15px; font-weight: 900; color: #2A0245; border-top: 2px solid #6F03A6; }
  .foot { font-size: 11px; color: #64748B; text-align: center; margin-top: 24px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">zoopp</div>
      <div class="sub">Monthly Dedicated MIS &amp; ${r.is_milk_gta ? 'GTA Milk Bill' : 'Tax Invoice'}</div>
    </div>
    <span class="badge">${r.client_status}</span>
  </div>
  <div class="meta">
    <div><strong>Bill Month:</strong> ${r.billing_month}</div>
    <div><strong>Client:</strong> ${r.customer_name || 'Zoopp Business Client'} ${r.customer_gstin ? `(GSTIN: ${r.customer_gstin})` : ''}</div>
    <div><strong>Truck:</strong> ${r.vehicle_number || 'Assigned Dedicated Reefer'}</div>
    <div><strong>Route:</strong> ${r.origin_address || 'Plant'} → ${r.destination_address || 'Hub'}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th>Details</th>
        <th class="right">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Monthly Fixed Rent</td>
        <td>Up to ${r.included_km_per_month || 3000} km, ${r.daily_shift_hours || 12} hrs/day</td>
        <td class="right">₹${fmt(r.base_rent)}</td>
      </tr>
      <tr>
        <td>Extra KM (${r.extra_km || 0} km)</td>
        <td>Total ${r.total_km_run || 0} km @ ₹${r.extra_km_rate || 25}/km</td>
        <td class="right">₹${fmt(r.extra_km_amount)}</td>
      </tr>
      <tr>
        <td>Driver Overtime (OT)</td>
        <td>Beyond ${r.daily_shift_hours || 12} hrs/day @ ₹${r.ot_rate_per_hour || 300}/hr</td>
        <td class="right">₹${fmt(r.ot_amount)}</td>
      </tr>
      <tr>
        <td>Waiting / Halting (AC ON)</td>
        <td>Charged per hour @ ₹${r.halting_rate_per_hour || 300}/hr</td>
        <td class="right">₹${fmt(r.halting_amount)}</td>
      </tr>
      <tr>
        <td>FASTag Highway Tolls</td>
        <td>Actual synced toll sheet</td>
        <td class="right">₹${fmt(r.fastag_toll_total)}</td>
      </tr>
      <tr class="total-row">
        <td colspan="2">Total Bill Payable ${r.is_milk_gta ? '(GTA)' : ''}</td>
        <td class="right">₹${fmt(r.total_bill_amount)}</td>
      </tr>
    </tbody>
  </table>
  <div class="foot">Generated digitally by Zoopp Logistics Platform • Contract ID: ${String(r.contract_id).slice(0, 8).toUpperCase()}</div>
</body>
</html>`;

    const exp = String(Date.now() + 30 * 60 * 1000);
    const secret = process.env.JWT_SECRET || 'zoopp-mis-pdf-secret';
    const sig = createHmac('sha256', secret).update(`${misId}:${exp}`).digest('hex');
    const apiPublicUrl = (process.env.API_PUBLIC_URL || 'https://feevault-backend.onrender.com').replace(/\/$/, '');
    const pdfDownloadUrl = `${apiPublicUrl}/api/v1/dedicated/mis/${misId}/bill-pdf?exp=${exp}&sig=${sig}`;

    return { success: true, html, invoice: r, pdfDownloadUrl };
  }

  async generateMisPdfBuffer(misId: string, exp?: string, sig?: string): Promise<{ buffer: Buffer; filename: string }> {
    if (!exp || !sig || Number(exp) < Date.now()) {
      throw new ForbiddenException('PDF download link expired. Please reopen the bill in app.');
    }
    const secret = process.env.JWT_SECRET || 'zoopp-mis-pdf-secret';
    const expected = createHmac('sha256', secret).update(`${misId}:${exp}`).digest('hex');
    if (sig !== expected) {
      throw new ForbiddenException('Invalid PDF signature.');
    }

    const res = await this.db.query(
      `SELECT
         m.*,
         dc.contract_duration,
         dc.included_km_per_month,
         dc.extra_km_rate,
         dc.daily_shift_hours,
         dc.ot_rate_per_hour,
         dc.halting_rate_per_hour,
         dc.origin_address,
         dc.destination_address,
         cp.company_name AS customer_name,
         cp.gstin AS customer_gstin,
         v.registration_number AS vehicle_number
       FROM monthly_mis_invoices m
       JOIN dedicated_contracts dc ON dc.id = m.contract_id
       LEFT JOIN customer_profiles cp ON cp.id = dc.customer_id
       LEFT JOIN vehicles v ON v.id = dc.assigned_vehicle_id
       WHERE m.id = $1
       LIMIT 1`,
      [misId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('MIS invoice not found');
    }
    const r = res.rows[0];
    const fmt = (n: any) =>
      `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const statusLabel = r.paid_at ? 'PAID' : String(r.client_status || 'PENDING').toUpperCase();

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 45 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Header
      doc.fillColor('#6F03A6').fontSize(24).font('Helvetica-Bold').text('zoopp', 45, 45);
      doc.fillColor('#64748B').fontSize(10).font('Helvetica')
        .text(`Monthly Dedicated MIS & ${r.is_milk_gta ? 'GTA Milk Bill' : 'Tax Invoice'}`, 45, 74);
      doc.fillColor(r.paid_at ? '#059669' : '#B45309').fontSize(12).font('Helvetica-Bold')
        .text(`STATUS: ${statusLabel}`, 400, 52, { align: 'right', width: 150 });

      doc.moveTo(45, 96).lineTo(550, 96).lineWidth(2).strokeColor('#6F03A6').stroke();

      // Meta box
      doc.fillColor('#1E1B18').fontSize(10.5).font('Helvetica-Bold').text('Bill Month:', 45, 114);
      doc.font('Helvetica').text(String(r.billing_month || ''), 140, 114);

      doc.font('Helvetica-Bold').text('Client:', 45, 132);
      doc.font('Helvetica').text(`${r.customer_name || 'Zoopp Business Client'}${r.customer_gstin ? ` (GSTIN: ${r.customer_gstin})` : ''}`, 140, 132);

      doc.font('Helvetica-Bold').text('Truck:', 45, 150);
      doc.font('Helvetica').text(String(r.vehicle_number || 'Assigned Dedicated Reefer'), 140, 150);

      doc.font('Helvetica-Bold').text('Route:', 45, 168);
      doc.font('Helvetica').text(`${r.origin_address || 'Origin Plant'} -> ${r.destination_address || 'Delivery Hub'}`, 140, 168, { width: 410 });

      // Table Header
      let y = 215;
      doc.rect(45, y, 505, 24).fill('#6F03A6');
      doc.fillColor('#FFFFFF').fontSize(10).font('Helvetica-Bold');
      doc.text('Particulars', 55, y + 7);
      doc.text('Usage / Basis', 260, y + 7);
      doc.text('Amount', 440, y + 7, { width: 100, align: 'right' });
      y += 28;

      const rows = [
        ['Base Monthly Rent', `Up to ${r.included_km_per_month || 3000} km (Run: ${r.total_km_run} km)`, fmt(r.base_rent)],
        ['Extra KM Charges', `${r.extra_km || 0} km @ Rs. ${r.extra_km_rate || 25}/km`, fmt(r.extra_km_amount)],
        ['Driver Overtime (OT)', `Beyond ${r.daily_shift_hours || 12} hrs/day @ Rs. ${r.ot_rate_per_hour || 300}/hr`, fmt(r.ot_amount)],
        ['Waiting / Halting (AC ON)', `Beyond 3 hrs @ Rs. ${r.halting_rate_per_hour || 300}/hr`, fmt(r.halting_amount)],
        ['FASTag Highway Tolls', 'Actual synced FASTag statement', fmt(r.fastag_toll_total)],
      ];

      doc.font('Helvetica').fontSize(10).fillColor('#1E1B18');
      for (const [col1, col2, col3] of rows) {
        doc.font('Helvetica-Bold').text(col1, 55, y + 6);
        doc.font('Helvetica').text(col2, 260, y + 6, { width: 175 });
        doc.font('Helvetica-Bold').text(col3, 440, y + 6, { width: 100, align: 'right' });
        y += 28;
        doc.moveTo(45, y).lineTo(550, y).lineWidth(0.5).strokeColor('#E2E8F0').stroke();
      }

      // Total
      y += 6;
      doc.rect(45, y, 505, 30).fill('#F5ECFC');
      doc.fillColor('#2A0245').fontSize(12).font('Helvetica-Bold');
      doc.text(`Total Bill Payable ${r.is_milk_gta ? '(GTA)' : ''}`, 55, y + 9);
      doc.text(fmt(r.total_bill_amount), 420, y + 9, { width: 120, align: 'right' });

      doc.fillColor('#64748B').fontSize(9).font('Helvetica')
        .text(`Generated digitally by Zoopp Logistics Platform • Contract ID: ${String(r.contract_id).slice(0, 8).toUpperCase()}`, 45, 760, { align: 'center', width: 505 });

      doc.end();
    });

    return {
      buffer,
      filename: `Zoopp-MIS-${r.billing_month || 'Invoice'}.pdf`,
    };
  }

  async adminListContracts() {
    const [contracts, vehicles, drivers] = await Promise.all([
      this.db.query(
        `SELECT
           dc.*,
           cp.company_name AS customer_name,
           cp.gstin AS customer_gstin,
           v.registration_number AS vehicle_number,
           d.full_name AS driver_name,
           COALESCE((
             SELECT SUM(dl.total_km)::int
             FROM daily_duty_logs dl
             WHERE dl.contract_id = dc.id
               AND to_char(dl.log_date, 'YYYY-MM') = to_char(NOW(), 'YYYY-MM')
           ), 0) AS current_month_km
         FROM dedicated_contracts dc
         LEFT JOIN customer_profiles cp ON cp.id = dc.customer_id
         LEFT JOIN vehicles v ON v.id = dc.assigned_vehicle_id
         LEFT JOIN drivers d ON d.id = dc.assigned_driver_id
         ORDER BY CASE WHEN dc.status = 'pending_assignment' THEN 0 ELSE 1 END, dc.created_at DESC`,
      ),
      this.db.query(
        `SELECT id, registration_number, vehicle_class, owner_user_id, fleet_owner_user_id
         FROM vehicles WHERE is_active = true ORDER BY registration_number ASC`,
      ),
      this.db.query(
        `SELECT id, full_name, mobile_number, user_id
         FROM drivers WHERE is_active = true ORDER BY full_name ASC`,
      ),
    ]);
    return {
      success: true,
      data: {
        contracts: contracts.rows,
        vehicles: vehicles.rows,
        drivers: drivers.rows,
      },
    };
  }

  async adminAssignContract(
    contractId: string,
    body: { assignedVehicleId: string; assignedDriverId?: string },
  ) {
    if (!body.assignedVehicleId) {
      throw new BadRequestException('assignedVehicleId is required');
    }
    const veh = await this.db.query(
      `SELECT id, owner_user_id, fleet_owner_user_id FROM vehicles WHERE id = $1 LIMIT 1`,
      [body.assignedVehicleId],
    );
    if (veh.rows.length === 0) {
      throw new NotFoundException('Vehicle not found');
    }
    const ownerUserId = veh.rows[0].fleet_owner_user_id || veh.rows[0].owner_user_id;
    let vendorId: string | null = null;
    if (ownerUserId) {
      const vp = await this.db.query(
        `SELECT id FROM vendor_profiles WHERE user_id = $1 LIMIT 1`,
        [ownerUserId],
      );
      vendorId = vp.rows[0]?.id || null;
    }

    const res = await this.db.query(
      `UPDATE dedicated_contracts
       SET assigned_vehicle_id = $2,
           assigned_driver_id = COALESCE($3, assigned_driver_id),
           vendor_id = COALESCE($4, vendor_id),
           status = 'active'
       WHERE id = $1
       RETURNING *`,
      [contractId, body.assignedVehicleId, body.assignedDriverId || null, vendorId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Dedicated contract not found');
    }
    return { success: true, data: res.rows[0] };
  }

  async adminListMisInvoices() {
    const res = await this.db.query(
      `SELECT
         m.*,
         cp.company_name AS customer_name,
         v.registration_number AS vehicle_number,
         dc.origin_address,
         dc.destination_address
       FROM monthly_mis_invoices m
       JOIN dedicated_contracts dc ON dc.id = m.contract_id
       LEFT JOIN customer_profiles cp ON cp.id = dc.customer_id
       LEFT JOIN vehicles v ON v.id = dc.assigned_vehicle_id
       ORDER BY m.billing_month DESC, m.created_at DESC`,
    );
    return { success: true, data: res.rows };
  }

  async requestDieselAdvance(
    userId: string,
    body: { contractId?: string; bookingId?: string; amount: number },
  ) {
    const drv = await this.db.query(
      `SELECT id FROM drivers WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    if (drv.rows.length === 0) {
      throw new NotFoundException('Driver profile not found');
    }
    const amount = Number(body.amount);
    if (!amount || amount <= 0) {
      throw new BadRequestException('amount must be greater than 0');
    }
    const res = await this.db.query(
      `INSERT INTO diesel_advances (driver_id, contract_id, booking_id, amount, status)
       VALUES ($1, $2, $3, $4, 'requested')
       RETURNING *`,
      [drv.rows[0].id, body.contractId || null, body.bookingId || null, amount],
    );
    return { success: true, data: res.rows[0] };
  }

  async listDieselAdvances(userId: string) {
    const res = await this.db.query(
      `SELECT da.*
       FROM diesel_advances da
       JOIN drivers d ON d.id = da.driver_id
       WHERE d.user_id = $1
       ORDER BY da.created_at DESC`,
      [userId],
    );
    return { success: true, data: res.rows };
  }

  async updateDieselAdvanceStatus(
    advanceId: string,
    body: { status: 'approved' | 'paid' | 'deducted' | 'rejected'; deductedInMisId?: string },
  ) {
    const res = await this.db.query(
      `UPDATE diesel_advances
       SET status = $2,
           deducted_in_mis_id = COALESCE($3, deducted_in_mis_id)
       WHERE id = $1
       RETURNING *`,
      [advanceId, body.status, body.deductedInMisId || null],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Diesel advance not found');
    }
    return { success: true, data: res.rows[0] };
  }

  async createOneTimeTrackingLink(bookingId: string) {
    const shareToken = `ot-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const res = await this.db.query(
      `INSERT INTO tracking_share_links (booking_id, share_token, is_expired)
       VALUES ($1, $2, FALSE)
       RETURNING *`,
      [bookingId, shareToken],
    );
    return { success: true, data: res.rows[0] };
  }

  async handleOneTimeTrackingLink(
    token: string,
    action: 'open' | 'close',
  ) {
    const linkRes = await this.db.query(
      `SELECT * FROM tracking_share_links WHERE share_token = $1 LIMIT 1`,
      [token],
    );
    if (linkRes.rows.length === 0) {
      throw new NotFoundException('Tracking link not found');
    }
    const link = linkRes.rows[0];
    if (link.is_expired) {
      throw new GoneException(
        'This one-time live tracking link has expired and cannot be reopened.',
      );
    }

    if (action === 'open') {
      const updated = await this.db.query(
        `UPDATE tracking_share_links
         SET opened_at = COALESCE(opened_at, NOW())
         WHERE id = $1
         RETURNING *`,
        [link.id],
      );
      return { success: true, data: updated.rows[0] };
    }

    const closed = await this.db.query(
      `UPDATE tracking_share_links
       SET closed_at = NOW(), is_expired = TRUE
       WHERE id = $1
       RETURNING *`,
      [link.id],
    );
    return {
      success: true,
      message: 'Tracking link closed and permanently expired.',
      data: closed.rows[0],
    };
  }
}
