import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

const PINCODE_RE = /^\d{6}$/;

function parseTempRange(text?: string | null): { min: number; max: number } | null {
  if (!text) return null;
  const m = text.match(/(-?\d+(?:\.\d+)?)\s*°?\s*C?\s*to\s*\+?(-?\d+(?:\.\d+)?)/i);
  return m ? { min: Number(m[1]), max: Number(m[2]) } : null;
}

// a truck can serve a band if the two ranges overlap
function supportsBand(
  vehicle: { min: number; max: number } | null,
  band: { min: number; max: number },
): boolean {
  return !!vehicle && vehicle.min <= band.max && vehicle.max >= band.min;
}

@Injectable()
export class MasterService {
  constructor(private readonly db: DatabaseService) {}

  async getAvailableHiringModels(userId: string) {
    const profile = await this.db.query(
      `SELECT id FROM customer_profiles WHERE user_id = $1`,
      [userId],
    );
    const customerId = profile.rows[0]?.id;

    const models = await this.db.query(
      `SELECT code, name, description, requires_contract
       FROM hiring_models WHERE is_active = true ORDER BY sort_order ASC`,
    );

    const contracts = customerId
      ? await this.db.query(
          `SELECT id, hiring_model::text AS hiring_model,
                  COALESCE(rate_card_name, contract_number, contract_ref) AS name,
                  to_char(start_date, 'YYYY-MM-DD') AS valid_from,
                  to_char(end_date, 'YYYY-MM-DD') AS valid_to
           FROM master_contracts
           WHERE customer_id = $1 AND status = 'active'
             AND hiring_model IS NOT NULL
             AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE
           ORDER BY end_date ASC`,
          [customerId],
        )
      : { rows: [] };

    const hiringModels = models.rows.map((m) => {
      const list = m.requires_contract
        ? contracts.rows
            .filter((c) => c.hiring_model === m.code)
            .map((c) => ({
              contractId: c.id,
              name: c.name,
              validFrom: c.valid_from,
              validTo: c.valid_to,
            }))
        : [];
      const enabled = !m.requires_contract || list.length > 0;
      return {
        id: m.code,
        label: m.name,
        description: m.description,
        requiresContract: m.requires_contract,
        enabled,
        ...(enabled ? {} : { reason: 'No active contract. Please contact your account manager.' }),
        contracts: list,
      };
    });
    return { hiringModels };
  }

  async checkServiceability(
    originPincode: string,
    destinationPincode: string,
    serviceType = 'FTL',
  ) {
    if (!PINCODE_RE.test(originPincode ?? '') || !PINCODE_RE.test(destinationPincode ?? '')) {
      throw new BadRequestException('Enter valid 6-digit pincodes');
    }
    if (serviceType !== 'FTL') {
      throw new BadRequestException('Only FTL is supported');
    }

    const find = (p: string) =>
      this.db.query(
        `SELECT pincode, city, state, is_active FROM service_pincodes WHERE pincode = $1`,
        [p],
      );
    const [origin, destination] = await Promise.all([
      find(originPincode),
      find(destinationPincode),
    ]);
    const o = origin.rows[0];
    const d = destination.rows[0];

    if (!o?.is_active) {
      return { isServiceable: false, reason: 'Pickup location is not serviceable' };
    }
    if (!d?.is_active) {
      return { isServiceable: false, reason: 'Drop location is not serviceable' };
    }

    const corridor = await this.db.query(
      `SELECT name, distance_km, transit_hours FROM service_corridors
       WHERE is_active = true AND origin_city = $1 AND destination_city = $2`,
      [o.city, d.city],
    );
    if (!corridor.rows.length) {
      return {
        isServiceable: false,
        reason: 'No reefer fleet currently available on this corridor.',
      };
    }
    const c = corridor.rows[0];
    const { vehicleClasses } = await this.getVehicleClasses();

    return {
      isServiceable: true,
      corridorName: c.name,
      estimatedDistanceKm: Number(c.distance_km),
      estimatedTransitHours: Number(c.transit_hours),
      origin: { city: o.city, state: o.state },
      destination: { city: d.city, state: d.state },
      availableVehicleClasses: vehicleClasses,
    };
  }


  async getCargoCategories() {
  const result = await this.db.query(
    `SELECT code, name, default_temp_band, is_strong_odour
     FROM cargo_categories
     WHERE is_active = true AND is_visible = true
     ORDER BY sort_order ASC`,
  );
  const categories = result.rows.map((r) => ({
    id: r.code,
    label: r.name,
    defaultTempBand: r.default_temp_band,
    isStrongOdour: r.is_strong_odour,
  }));
  return { categories };
}

  async getVehicleClasses(_hiringModel?: string) {
    const [classes, bands] = await Promise.all([
      this.db.query(
        `SELECT class_id, class_name, description, payload_kg, volume_m3,
                temperature_range, compartments
         FROM admin_vehicle_classes
         WHERE is_active = true
         ORDER BY payload_kg ASC`,
      ),
      this.db.query(
        `SELECT id, min_temp_c, max_temp_c FROM temp_sla_bands
         WHERE is_active = true ORDER BY min_temp_c ASC`,
      ),
    ]);

    const vehicleClasses = classes.rows.map((r) => {
      const range = parseTempRange(r.temperature_range);
      return {
        id: r.class_id,
        label: r.class_name,
        description: r.description,
        payloadTons: Number(r.payload_kg) / 1000,
        volumeCbm: r.volume_m3 == null ? null : Number(r.volume_m3),
        compartments: r.compartments,
        isReefer: true,
        temperatureRange: r.temperature_range,
        minTempC: range?.min ?? null,
        maxTempC: range?.max ?? null,
        supportedTempBands: bands.rows
          .filter((b) =>
            supportsBand(range, { min: Number(b.min_temp_c), max: Number(b.max_temp_c) }),
          )
          .map((b) => b.id),
      };
    });
    return { vehicleClasses };
  }

  async getTemperatureBands(vehicleClassId?: string) {
    let range: { min: number; max: number } | null = null;
    if (vehicleClassId) {
      const v = await this.db.query(
        `SELECT temperature_range FROM admin_vehicle_classes
         WHERE class_id = $1 AND is_active = true`,
        [vehicleClassId],
      );
      if (!v.rows.length) throw new NotFoundException('Vehicle class not found');
      range = parseTempRange(v.rows[0].temperature_range);
    }

    const result = await this.db.query(
      `SELECT id, name, min_temp_c, max_temp_c, description
       FROM temp_sla_bands WHERE is_active = true ORDER BY min_temp_c ASC`,
    );

    const tempBands = result.rows.map((b) => {
      const min = Number(b.min_temp_c);
      const max = Number(b.max_temp_c);
      const enabled = !vehicleClassId || supportsBand(range, { min, max });
      return {
        id: b.id,
        label: b.name,
        rangeMin: min,
        rangeMax: max,
        unit: 'celsius',
        examples: b.description,
        enabled,
        ...(enabled ? {} : { reason: 'Selected vehicle cannot hold this temperature' }),
      };
    });
    return { tempBands };
  }

  async getPackagingTypes() {
    return {
      packagingTypes: [
        { id: 'insulated_cartons', label: 'Insulated Cartons' },
        { id: 'euro_pallets', label: 'Euro Pallets' },
        { id: 'hdpe_crates', label: 'HDPE Crates' },
        { id: 'corrugated_master_boxes', label: 'Corrugated Master Boxes' },
      ],
    };
  }

  async getDietaryFlags() {
    return {
      dietaryFlags: [
        { id: 'vegetarian', label: 'Vegetarian' },
        { id: 'non_vegetarian', label: 'Non Vegetarian' },
        { id: 'jain', label: 'Jain' },
        { id: 'halal', label: 'Halal' },
      ],
    };
  }
}