import { Injectable, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { MasterService } from '../master/master.service';
import { CompatibilityCheckDto } from './dto/cargo.dto';

interface Issue {
  type: string;
  message: string;
  lineIndexes: number[];          // positions in cargoLines, starting at 0
  suggestedAction?: string;
}

function formatInr(minor: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR',
    minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(minor / 100);
}

@Injectable()
export class CargoService {
  constructor(
    private readonly db: DatabaseService,
    private readonly masterService: MasterService,
  ) {}

  async checkCargoCompatibility(dto: CompatibilityCheckDto) {
    const lines = dto.cargoLines;
    const all = lines.map((_, i) => i);

    // 1. categories
    const codes = Array.from(new Set(lines.map((l) => l.category)));
    const catRes = await this.db.query(
      `SELECT code, name, rule_group, default_temp_band,
              is_strong_odour, is_odour_sensitive, is_pharma
       FROM cargo_categories WHERE is_active = true AND code = ANY($1::text[])`,
      [codes],
    );
    const cats = new Map<string, any>(
      catRes.rows.map((r: any) => [r.code, r] as [string, any]),
    );
    const unknown = all.filter((i) => !cats.has(lines[i].category));
    if (unknown.length) {
      throw new BadRequestException(
        `Unknown cargo category on line ${unknown.map((i) => i + 1).join(', ')}`,
      );
    }

    // 2. truck and temperature band
    const { vehicleClasses } = await this.masterService.getVehicleClasses();
    const truck = vehicleClasses.find((v) => v.id === dto.vehicleClassId);
    if (!truck) throw new BadRequestException('Invalid vehicle class');

    const bandRes = await this.db.query(
      `SELECT id, name FROM temp_sla_bands WHERE id = $1 AND is_active = true`,
      [dto.tempBandId],
    );
    if (!bandRes.rows.length) throw new BadRequestException('Invalid temperature band');
    const bandName = bandRes.rows[0].name;
    const multi = (truck.compartments ?? 1) >= 2;

    // 3. totals
    const totalWeightKg = lines.reduce((s, l) => s + l.weightKg, 0);
    const totalCartons = lines.reduce((s, l) => s + l.quantityCartons, 0);
    const totalDeclaredValueMinor = lines.reduce((s, l) => s + l.declaredValueMinor, 0);

    const conflicts: Issue[] = [];
    const warnings: Issue[] = [];

    // 4. pharma gating
    const pharmaIdx = all.filter((i) => cats.get(lines[i].category).is_pharma);
    const isPharmaCargo = pharmaIdx.length > 0;
    const pharmaGating = {
      isPharmaCargo,
      isBookingBlocked: isPharmaCargo,
      requiredDocuments: isPharmaCargo
        ? ['Form 20B/21B Wholesale Drug License', 'GDP Cold-Chain Packaging Certificate']
        : [],
      notice: isPharmaCargo
        ? 'Booking cannot be confirmed until your drug licence is verified by Admin Ops.'
        : null,
    };
    if (isPharmaCargo && pharmaIdx.length < lines.length) {
      conflicts.push({
        type: 'pharma_segregation',
        message: 'Pharma cargo needs a dedicated compartment or vehicle and cannot share with food.',
        lineIndexes: all,
        suggestedAction: 'Book pharma cargo as a separate trip',
      });
    }

    // 5. truck checks
    if (!truck.supportedTempBands.includes(dto.tempBandId)) {
      conflicts.push({
        type: 'temperature_not_supported',
        message: `${truck.label} supports ${truck.temperatureRange}, so it cannot run the ${bandName} band.`,
        lineIndexes: all,
        suggestedAction: 'Choose a truck that supports this temperature band',
      });
    }
    if (totalWeightKg > truck.payloadTons * 1000) {
      conflicts.push({
        type: 'payload_exceeded',
        message: `Total weight ${totalWeightKg} kg is above the ${truck.payloadTons * 1000} kg payload of ${truck.label}.`,
        lineIndexes: all,
        suggestedAction: 'Choose a larger truck or split into two trips',
      });
    }

    // 6. cargo that normally travels at another temperature band
    const bandMismatch = all.filter(
      (i) => cats.get(lines[i].category).default_temp_band !== dto.tempBandId,
    );
    if (bandMismatch.length) {
      warnings.push({
        type: 'category_temperature_mismatch',
        message: 'Some cargo normally travels at a different temperature band. Please confirm the temperature.',
        lineIndexes: bandMismatch,
      });
    }

    // 7. veg / jain with non-veg, and strong odour with odour-sensitive cargo
    const separation = (issue: Issue) => {
      if (multi) warnings.push(issue);
      else conflicts.push({
        ...issue,
        suggestedAction: 'Choose a multi-compartment truck or split into two trips',
      });
    };

    const vegIdx = all.filter((i) => ['vegetarian', 'jain'].includes(lines[i].dietaryFlag));
    const nonVegIdx = all.filter((i) => ['non_vegetarian', 'halal'].includes(lines[i].dietaryFlag));
    if (vegIdx.length && nonVegIdx.length) {
      separation({
        type: 'veg_nonveg_separation',
        message: multi
          ? 'Vegetarian/Jain and non-vegetarian cargo must be loaded in separate compartments.'
          : 'Vegetarian/Jain and non-vegetarian cargo cannot share a single-compartment truck.',
        lineIndexes: [...vegIdx, ...nonVegIdx].sort((a, b) => a - b),
      });
    }

    const strongIdx = all.filter((i) => cats.get(lines[i].category).is_strong_odour);
    const sensitiveIdx = all.filter((i) => cats.get(lines[i].category).is_odour_sensitive);
    if (strongIdx.length && sensitiveIdx.length) {
      separation({
        type: 'odour_transfer',
        message: multi
          ? 'Strong-odour cargo must be isolated in its own compartment, away from ice cream, dairy and cakes.'
          : 'Strong-odour cargo cannot share a single-compartment truck with ice cream, dairy or cakes.',
        lineIndexes: [...strongIdx, ...sensitiveIdx].sort((a, b) => a - b),
      });
    }

    // 8. category pair rules from the database
    const ruleRes = await this.db.query(
      `SELECT group_a, group_b, verdict, message FROM cargo_group_rules WHERE is_active = true`,
    );
    const rules = new Map<string, any>();
    for (const r of ruleRes.rows) {
      rules.set(`${r.group_a}|${r.group_b}`, r);
      rules.set(`${r.group_b}|${r.group_a}`, r);
    }
    const hits = new Map<string, { rule: any; idx: Set<number> }>();
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const ga = cats.get(lines[i].category).rule_group;
        const gb = cats.get(lines[j].category).rule_group;
        if (ga === gb) continue;
        const rule = rules.get(`${ga}|${gb}`);
        if (!rule) continue;
        const key = `${rule.group_a}|${rule.group_b}`;
        const hit = hits.get(key) ?? { rule, idx: new Set<number>() };
        hit.idx.add(i);
        hit.idx.add(j);
        hits.set(key, hit);
      }
    }
    for (const { rule, idx } of hits.values()) {
      const issue: Issue = {
        type: 'category_rule',
        message: rule.message,
        lineIndexes: Array.from(idx).sort((a, b) => a - b),
      };
      if (rule.verdict === 'never_share') {
        conflicts.push({ ...issue, suggestedAction: 'Split into two trips' });
      } else {
        warnings.push(issue);
      }
    }

    // 9. allergens
    if (lines.length > 1) {
      const names = new Set<string>();
      lines.forEach((l) => l.allergens.forEach((a) => names.add(a.toLowerCase())));
      const partial = Array.from(names).filter(
        (a) => lines.some((l) => l.allergens.map((x) => x.toLowerCase()).includes(a)) &&
               lines.some((l) => !l.allergens.map((x) => x.toLowerCase()).includes(a)),
      );
      if (partial.length) {
        warnings.push({
          type: 'allergen_cross_contact',
          message: `Cargo containing ${partial.join(', ')} shares the truck with other cargo. Sealed packaging and clean separation are required.`,
          lineIndexes: all.filter((i) => lines[i].allergens.length > 0),
        });
      }
    }

    // 10. final status
    const blocked = conflicts.length > 0 || isPharmaCargo;
    const segregationStatus = blocked
      ? 'blocked'
      : warnings.length
      ? 'cleared_with_conditions'
      : 'cleared';

    return {
      isCompatible: !blocked,
      segregationStatus,
      totalWeightKg,
      totalCartons,
      totalDeclaredValueMinor,
      totalDeclaredValueFormatted: formatInr(totalDeclaredValueMinor),
      pharmaGating,
      warnings,
      conflicts,
    };
  }
}