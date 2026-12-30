import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { MasterService } from '../master/master.service';
import { GenerateQuoteDto } from './dto/quote.dto';

function formatInr(minor: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(minor / 100);
}

const bad = (code: string, message: string) => new BadRequestException({ code, message });

@Injectable()
export class QuotesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly master: MasterService,
  ) {}

  async generate(userId: string, dto: GenerateQuoteDto) {
    const cust = await this.db.query(`SELECT id FROM customer_profiles WHERE user_id = $1`, [userId]);
    if (!cust.rows.length) throw bad('NO_CUSTOMER_PROFILE', 'Customer profile not found');
    const customerId = cust.rows[0].id;
    const hiringModel = dto.hiringModel ?? 'on_call';

    // route, truck, temperature and weight are checked here again, on the server
    const svc: any = await this.master.checkServiceability(
      dto.originPincode,
      dto.destinationPincode,
      'FTL',
      dto.originLat,
      dto.originLng,
      dto.destinationLat,
      dto.destinationLng,
    );
    if (!svc.isServiceable) throw bad('NOT_SERVICEABLE', svc.reason);

    const truck = (svc.availableVehicleClasses as any[]).find((v) => v.id === dto.vehicleClassId);
    if (!truck) throw bad('INVALID_VEHICLE_CLASS', 'Invalid vehicle class');
    if (!truck.supportedTempBands.includes(dto.tempBandId)) {
      throw bad('TEMP_NOT_SUPPORTED', `${truck.label} cannot run this temperature band.`);
    }
    if (dto.totalWeightKg > truck.payloadTons * 1000) {
      throw bad('PAYLOAD_EXCEEDED', `Total weight is above the ${truck.payloadTons * 1000} kg payload of ${truck.label}.`);
    }

    const band = await this.db.query(`SELECT name FROM temp_sla_bands WHERE id = $1 AND is_active = true`, [dto.tempBandId]);
    if (!band.rows.length) throw bad('INVALID_TEMP_BAND', 'Invalid temperature band');
    const bandName = band.rows[0].name;

    // contract models need one of this customer's active contracts
    let contractId: string | null = null;
    if (hiringModel === 'monthly_contract' || hiringModel === 'annual_contract') {
      if (!dto.contractId) throw bad('CONTRACT_REQUIRED', 'Please choose a contract.');
      const c = await this.db.query(
        `SELECT id FROM master_contracts
         WHERE id = $1 AND customer_id = $2 AND status = 'active' AND hiring_model::text = $3
           AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE`,
        [dto.contractId, customerId, hiringModel],
      );
      if (!c.rows.length) throw bad('CONTRACT_INVALID', 'This contract is not active for your account.');
      contractId = c.rows[0].id;
    }

    // rates come from the database, never from the code
    const [vr, tb, st] = await Promise.all([
      this.db.query(
        `SELECT base_fee_minor, per_km_minor, min_fare_minor FROM pricing_vehicle_rates
         WHERE vehicle_class_id = $1 AND is_active = true`, [dto.vehicleClassId]),
      this.db.query(
        `SELECT surcharge_per_km_minor FROM pricing_temp_bands
         WHERE temp_band_id = $1 AND is_active = true`, [dto.tempBandId]),
      this.db.query(`SELECT code, value FROM pricing_settings`),
    ]);
    if (!vr.rows.length || !tb.rows.length) {
      throw new ServiceUnavailableException({
        code: 'PRICING_NOT_CONFIGURED',
        message: 'Pricing is not set up for this truck and temperature yet.',
      });
    }
    const cfg = new Map<string, number>(st.rows.map((r: any) => [r.code, Number(r.value)] as [string, number]));
    const need = (k: string): number => {
      if (!cfg.has(k)) {
        throw new ServiceUnavailableException({ code: 'PRICING_NOT_CONFIGURED', message: `Pricing setting "${k}" is missing.` });
      }
      return cfg.get(k)!;
    };

    const km = Number(svc.estimatedDistanceKm);
    const rate = vr.rows[0];
    const isLocalSpot = hiringModel === 'on_call';
    const bookedSlabKm = isLocalSpot ? (km <= 50 ? 50 : 100) : null;
    const extraKmBeyond100 = isLocalSpot ? Math.max(0, km - 100) : 0;
    const slab100Minor = Math.round(Number(rate.min_fare_minor) + Number(rate.per_km_minor) * 50);
    const spotBase = isLocalSpot
      ? bookedSlabKm === 50
        ? Math.round(Number(rate.min_fare_minor))
        : Math.round(slab100Minor + Number(rate.per_km_minor) * extraKmBeyond100)
      : Math.max(
          Number(rate.min_fare_minor),
          Math.round(Number(rate.base_fee_minor) + Number(rate.per_km_minor) * km),
        );
    const isDedicated = hiringModel === 'dedicated_vehicle' || hiringModel === 'monthly_contract';
    const base = isDedicated ? Math.round(spotBase * 1.25) : spotBase;
    const reefer = Math.round(Number(tb.rows[0].surcharge_per_km_minor) * km);
    const precool = Math.round(need('precooling_iot_fee_minor'));
    const extraStopsCount = Math.max(0, Number(dto.intermediateStopsCount || 0));
    const extraStopsMinor = extraStopsCount * 50000;
    const tolls = isLocalSpot ? 0 : Math.round(need('toll_per_km_minor') * km);
    const gstBase = base + reefer + precool + extraStopsMinor + (need('gst_on_tolls') === 1 ? tolls : 0);
    const gst = Math.round((gstBase * need('gst_percent')) / 100);
    const total = base + reefer + precool + extraStopsMinor + tolls + gst;

    const lineItems = [
      {
        code: 'base',
        label: isDedicated
          ? `Dedicated FTL Reserve (~${km} km)`
          : isLocalSpot
            ? extraKmBeyond100 > 0
              ? `Local Spot Hire — 100 km Slab + ${extraKmBeyond100} km extra (~${km} km)`
              : `Local Spot Hire — ${bookedSlabKm} km Slab (~${km} km)`
            : `Base FTL Freight (~${km} km)`,
        amountMinor: base,
      },
      { code: 'reefer', label: `Reefer Cooling Surcharge (${bandName})`, amountMinor: reefer },
      { code: 'precooling', label: 'Pre-Cooling & Dual IoT Hardware Fee', amountMinor: precool },
      ...(extraStopsMinor > 0
        ? [{ code: 'extra_stops', label: `Extra Pickup/Drop Stops (${extraStopsCount})`, amountMinor: extraStopsMinor }]
        : []),
      ...(tolls > 0
        ? [{ code: 'tolls', label: 'FASTag Tolls (estimated, pass-through)', amountMinor: tolls }]
        : []),
      { code: 'gst', label: `GST @ ${need('gst_percent')}%`, amountMinor: gst },
    ].map((l) => ({ ...l, formatted: formatInr(l.amountMinor) }));

    // the token is shown once. Only its hash is saved.
    const quoteId = 'qte_' + randomBytes(5).toString('hex');
    const quoteToken = 'tok_' + randomBytes(24).toString('hex');
    const tokenHash = createHash('sha256').update(quoteToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await this.db.query(
      `INSERT INTO booking_quotes
        (quote_id, quote_ref, quote_token_hash, user_id, customer_id, origin_pincode, destination_pincode,
         vehicle_class_id, temp_band_id, total_weight_kg, intermediate_stops_count, distance_km,
         line_items_json, currency, total_amount_minor, total_amount_formatted, expires_in_seconds,
         expires_at, hiring_model, contract_id, transit_hours)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$19,$11,$12,'INR',$13,$14,900,$15,$16,$17,$18)`,
      [
        quoteId, 'CR-QTE-' + randomBytes(4).toString('hex').toUpperCase(), tokenHash, userId, customerId,
        dto.originPincode, dto.destinationPincode, dto.vehicleClassId, dto.tempBandId, dto.totalWeightKg,
        km, JSON.stringify(lineItems), total, formatInr(total), expiresAt, hiringModel, contractId,
        svc.estimatedTransitHours ?? null, extraStopsCount,
      ],
    );

    return {
      quoteId,
      quoteToken,
      expiresInSeconds: 900,
      currency: 'INR',
      rateSource: 'standard',   // contract and dedicated rate cards are not wired yet
      distanceKm: km,
      ...(isLocalSpot
        ? {
            slabMeta: {
              bookedSlabKm,
              extraPerKmInr: Number(rate.per_km_minor) / 100,
              extraKmNote: `Fixed ${bookedSlabKm} km slab. Extra distance beyond ${bookedSlabKm} km (End KM − Start KM − ${bookedSlabKm} km) charged at ₹${Number(rate.per_km_minor) / 100}/km.`,
            },
          }
        : {}),
      lineItems,
      totalAmountMinor: total,
      totalAmountFormatted: formatInr(total),
    };
  }
}
