import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class DedicatedService {
  constructor(private readonly db: DatabaseService) {}

  async createContract(
    userId: string,
    body: {
      customerId: string;
      vendorId?: string;
      assignedVehicleId?: string;
      assignedDriverId?: string;
      monthlyMinRent: number;
      includedKmPerMonth?: number;
      extraKmRate: number;
      dailyShiftHours?: number;
      otRatePerHour: number;
      haltingRatePerHour: number;
      startDate: string;
      endDate: string;
    },
  ) {
    let vendorId = body.vendorId;
    if (!vendorId) {
      const vp = await this.db.query(
        `SELECT id, vendor_type FROM vendor_profiles WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      if (vp.rows.length === 0) {
        throw new BadRequestException('vendorId or vendor profile is required');
      }
      if (vp.rows[0].vendor_type === '3pl_agent') {
        throw new ForbiddenException(
          'Dedicated contracts are only for Fleet Owners or Owner-Cum-Drivers',
        );
      }
      vendorId = vp.rows[0].id;
    }

    const res = await this.db.query(
      `INSERT INTO dedicated_contracts (
         customer_id,
         vendor_id,
         assigned_vehicle_id,
         assigned_driver_id,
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
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'active')
       RETURNING *`,
      [
        body.customerId,
        vendorId,
        body.assignedVehicleId || null,
        body.assignedDriverId || null,
        Number(body.monthlyMinRent),
        body.includedKmPerMonth ?? 3000,
        Number(body.extraKmRate),
        body.dailyShiftHours ?? 12,
        Number(body.otRatePerHour),
        Number(body.haltingRatePerHour),
        body.startDate,
        body.endDate,
      ],
    );

    return { success: true, data: res.rows[0] };
  }

  async listContracts(userId: string) {
    const res = await this.db.query(
      `SELECT
         dc.*,
         v.registration_number AS vehicle_number,
         d.full_name AS driver_name,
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
