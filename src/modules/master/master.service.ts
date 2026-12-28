import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

const PINCODE_RE = /^\d{6}$/;

const PIN_REGION_MAP: Record<string, { city: string; state: string }> = {
  '11': { city: 'New Delhi', state: 'Delhi' },
  '12': { city: 'Gurugram', state: 'Haryana' },
  '13': { city: 'Ambala', state: 'Haryana' },
  '14': { city: 'Ludhiana', state: 'Punjab' },
  '15': { city: 'Amritsar', state: 'Punjab' },
  '16': { city: 'Chandigarh', state: 'Chandigarh' },
  '20': { city: 'Noida', state: 'Uttar Pradesh' },
  '22': { city: 'Lucknow', state: 'Uttar Pradesh' },
  '24': { city: 'Bareilly', state: 'Uttar Pradesh' },
  '28': { city: 'Agra', state: 'Uttar Pradesh' },
  '30': { city: 'Jaipur', state: 'Rajasthan' },
  '31': { city: 'Udaipur', state: 'Rajasthan' },
  '32': { city: 'Kota', state: 'Rajasthan' },
  '34': { city: 'Jodhpur', state: 'Rajasthan' },
  '38': { city: 'Ahmedabad', state: 'Gujarat' },
  '39': { city: 'Surat', state: 'Gujarat' },
  '40': { city: 'Mumbai', state: 'Maharashtra' },
  '41': { city: 'Pune', state: 'Maharashtra' },
  '42': { city: 'Thane', state: 'Maharashtra' },
  '44': { city: 'Nagpur', state: 'Maharashtra' },
  '45': { city: 'Indore', state: 'Madhya Pradesh' },
  '46': { city: 'Bhopal', state: 'Madhya Pradesh' },
  '50': { city: 'Hyderabad', state: 'Telangana' },
  '51': { city: 'Tirupati', state: 'Andhra Pradesh' },
  '52': { city: 'Vijayawada', state: 'Andhra Pradesh' },
  '53': { city: 'Visakhapatnam', state: 'Andhra Pradesh' },
  '56': { city: 'Bengaluru', state: 'Karnataka' },
  '57': { city: 'Udupi / Mangaluru', state: 'Karnataka' },
  '58': { city: 'Hubballi', state: 'Karnataka' },
  '59': { city: 'Belagavi', state: 'Karnataka' },
  '60': { city: 'Chennai', state: 'Tamil Nadu' },
  '62': { city: 'Madurai', state: 'Tamil Nadu' },
  '64': { city: 'Coimbatore', state: 'Tamil Nadu' },
  '67': { city: 'Kozhikode', state: 'Kerala' },
  '68': { city: 'Kochi', state: 'Kerala' },
  '69': { city: 'Thiruvananthapuram', state: 'Kerala' },
  '70': { city: 'Kolkata', state: 'West Bengal' },
  '75': { city: 'Bhubaneswar', state: 'Odisha' },
  '78': { city: 'Guwahati', state: 'Assam' },
  '80': { city: 'Patna', state: 'Bihar' },
  '83': { city: 'Ranchi', state: 'Jharkhand' },
};

function resolveIndianPincodeRegion(pincode: string): { city: string; state: string } {
  const prefix2 = pincode.slice(0, 2);
  if (PIN_REGION_MAP[prefix2]) return PIN_REGION_MAP[prefix2];
  const zone = pincode[0];
  const zoneDefaults: Record<string, { city: string; state: string }> = {
    '1': { city: 'Delhi NCR', state: 'Delhi' },
    '2': { city: 'Lucknow', state: 'Uttar Pradesh' },
    '3': { city: 'Ahmedabad', state: 'Gujarat' },
    '4': { city: 'Mumbai', state: 'Maharashtra' },
    '5': { city: 'Bengaluru', state: 'Karnataka' },
    '6': { city: 'Chennai', state: 'Tamil Nadu' },
    '7': { city: 'Kolkata', state: 'West Bengal' },
    '8': { city: 'Patna', state: 'Bihar' },
  };
  return zoneDefaults[zone] ?? { city: `Zone-${prefix2}`, state: 'India' };
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateDistanceKmByPincode(originPin: string, destPin: string): number {
  if (originPin === destPin) return 35;
  if (originPin.slice(0, 3) === destPin.slice(0, 3)) return 65;
  if (originPin.slice(0, 2) === destPin.slice(0, 2)) return 190;
  if (originPin[0] === destPin[0]) return 420;
  return 850;
}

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
      `SELECT id, account_type, entity_type FROM customer_profiles WHERE user_id = $1`,
      [userId],
    );
    const customerId = profile.rows[0]?.id;
    const isIndividual =
      String(profile.rows[0]?.account_type || '').toLowerCase() === 'individual' ||
      String(profile.rows[0]?.entity_type || '').toLowerCase() === 'individual';

    const models = await this.db.query(
      `SELECT code, name, description, requires_contract
       FROM hiring_models WHERE is_active = true ORDER BY sort_order ASC`,
    );

    const visibleModels = isIndividual
      ? models.rows.filter((m) => !m.requires_contract)
      : models.rows;

    const contracts = customerId && !isIndividual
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

    const hiringModels = visibleModels.map((m) => {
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
    originLat?: number,
    originLng?: number,
    destinationLat?: number,
    destinationLng?: number,
  ) {
    if (!PINCODE_RE.test(originPincode ?? '') || !PINCODE_RE.test(destinationPincode ?? '')) {
      throw new BadRequestException('Enter valid 6-digit pincodes');
    }
    if (serviceType !== 'FTL') {
      throw new BadRequestException('Only FTL is supported');
    }

    const hasCoords =
      Number.isFinite(originLat) &&
      Number.isFinite(originLng) &&
      Number.isFinite(destinationLat) &&
      Number.isFinite(destinationLng);

    if (hasCoords) {
      const straightKm = haversineKm(originLat!, originLng!, destinationLat!, destinationLng!);
      if (straightKm < 0.5) {
        return {
          isServiceable: false,
          reason: 'Pickup and drop location cannot be the same. Please select a different delivery point.',
        };
      }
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
    const oRow = origin.rows[0];
    const dRow = destination.rows[0];

    if (oRow && oRow.is_active === false) {
      return { isServiceable: false, reason: 'Pickup location is not serviceable' };
    }
    if (dRow && dRow.is_active === false) {
      return { isServiceable: false, reason: 'Drop location is not serviceable' };
    }

    const o = oRow ?? resolveIndianPincodeRegion(originPincode);
    const d = dRow ?? resolveIndianPincodeRegion(destinationPincode);

    const corridor = await this.db.query(
      `SELECT name, distance_km, transit_hours FROM service_corridors
       WHERE is_active = true AND origin_city = $1 AND destination_city = $2`,
      [o.city, d.city],
    );
    const c = corridor.rows[0];
    const coordRoadKm = hasCoords
      ? Math.max(2, Math.round(haversineKm(originLat!, originLng!, destinationLat!, destinationLng!) * 1.32))
      : null;
    const estimatedDistanceKm =
      coordRoadKm ??
      (c ? Number(c.distance_km) : estimateDistanceKmByPincode(originPincode, destinationPincode));
    const estimatedTransitHours =
      c && !coordRoadKm
        ? Number(c.transit_hours)
        : Math.max(2, Math.round(estimatedDistanceKm / 42));
    const corridorName = c ? c.name : `${o.city} – ${d.city} Cold Corridor`;

    const { vehicleClasses } = await this.getVehicleClasses();

    return {
      isServiceable: true,
      corridorName,
      estimatedDistanceKm,
      estimatedTransitHours,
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

  async getHandlingInstructions() {
    await this.db.query(`
      CREATE TABLE IF NOT EXISTS public.handling_instructions (
        id VARCHAR(64) PRIMARY KEY,
        label TEXT NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT true
      )
    `);

    const countRes = await this.db.query(
      `SELECT COUNT(*)::int AS cnt FROM public.handling_instructions`,
    );
    if (Number(countRes.rows[0]?.cnt || 0) === 0) {
      await this.db.query(`
        INSERT INTO public.handling_instructions (id, label, sort_order) VALUES
          ('speed_limit_50', 'Fragile Cargo — Max Speed 50 km/h (e.g. Eggs)', 1),
          ('smooth_driving', 'No Sudden Braking / Smooth Driving', 2),
          ('continuous_cooling', 'Continuous Reefer Cooling (Do Not Turn Off)', 3),
          ('no_double_stack', 'Stacking Limit — Do Not Double Stack', 4),
          ('others', 'Others (Write Custom Instruction)', 99)
        ON CONFLICT (id) DO NOTHING
      `);
    } else {
      await this.db.query(`DELETE FROM public.handling_instructions WHERE id = 'none'`);
      await this.db.query(
        `UPDATE public.handling_instructions
         SET label = 'Fragile Cargo — Max Speed 50 km/h (e.g. Eggs)'
         WHERE id = 'speed_limit_50' AND label LIKE '%Glass%'`,
      );
    }

    const res = await this.db.query(
      `SELECT id, label
       FROM public.handling_instructions
       WHERE is_active = true
       ORDER BY sort_order ASC, label ASC`,
    );
    return { handlingInstructions: res.rows };
  }
}