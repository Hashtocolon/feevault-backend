import { Injectable, BadRequestException, NotFoundException,ConflictException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { CreateSavedLocationDto, UpdateSavedLocationDto } from './dto/saved-locations.dto';

const COLUMNS = `id, label, location_type, address, pincode, city, state,
                 contact_person, contact_phone, gate_dock_number,
                 access_instructions, latitude, longitude`;

@Injectable()
export class SavedLocationsService {
  constructor(private readonly db: DatabaseService) {}

  // saved_locations.customer_id holds the customer profile id, not the user id
  private async customerId(userId: string): Promise<string> {
    const r = await this.db.query(
      `SELECT id FROM customer_profiles WHERE user_id = $1`,
      [userId],
    );
    if (!r.rows.length) throw new BadRequestException('Customer profile not found');
    return r.rows[0].id;
  }

  private map(r: any) {
    return {
      id: r.id,
      label: r.label,
      type: r.location_type,
      address: r.address,
      pincode: r.pincode,
      city: r.city,
      state: r.state,
      contactPerson: r.contact_person,
      contactPhone: r.contact_phone,
      gateDockNumber: r.gate_dock_number,
      accessNotes: r.access_instructions,
      latitude: r.latitude == null ? null : Number(r.latitude),
      longitude: r.longitude == null ? null : Number(r.longitude),
    };
  }

  async list(userId: string) {
    const customerId = await this.customerId(userId);
    const r = await this.db.query(
      `SELECT ${COLUMNS} FROM saved_locations
       WHERE customer_id = $1 AND is_active = true
       ORDER BY created_at DESC`,
      [customerId],
    );
    return { locations: r.rows.map((x) => this.map(x)) };
  }

  async create(userId: string, dto: CreateSavedLocationDto) {
  const customerId = await this.customerId(userId);

  const duplicate = await this.db.query(
    `SELECT id FROM saved_locations
     WHERE customer_id = $1 AND is_active = true
       AND pincode = $2
       AND lower(trim(address)) = lower(trim($3))`,
    [customerId, dto.pincode, dto.address],
  );
  if (duplicate.rows.length) {
    throw new ConflictException('This address is already saved');
  }

  const r = await this.db.query(
    `INSERT INTO saved_locations
       (customer_id, user_id, label, location_type, address, pincode, city, state,
        contact_person, contact_phone, gate_dock_number, access_instructions,
        latitude, longitude)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING ${COLUMNS}`,
    [
      customerId, userId, dto.label, dto.type ?? 'warehouse', dto.address,
      dto.pincode, dto.city ?? null, dto.state ?? null, dto.contactPerson,
      dto.contactPhone, dto.gateDockNumber ?? null, dto.accessNotes ?? null,
      dto.latitude, dto.longitude,
    ],
  );
  return this.map(r.rows[0]);
}

  async update(userId: string, id: string, dto: UpdateSavedLocationDto) {
    const customerId = await this.customerId(userId);

    const fields: Record<string, string> = {
      label: 'label',
      type: 'location_type',
      address: 'address',
      pincode: 'pincode',
      city: 'city',
      state: 'state',
      contactPerson: 'contact_person',
      contactPhone: 'contact_phone',
      gateDockNumber: 'gate_dock_number',
      accessNotes: 'access_instructions',
      latitude: 'latitude',
      longitude: 'longitude',
    };

    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(fields)) {
      if ((dto as any)[key] !== undefined) {
        values.push((dto as any)[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (!sets.length) throw new BadRequestException('Nothing to update');

    values.push(id, customerId);
    const r = await this.db.query(
      `UPDATE saved_locations SET ${sets.join(', ')}
       WHERE id = $${values.length - 1} AND customer_id = $${values.length}
         AND is_active = true
       RETURNING ${COLUMNS}`,
      values,
    );
    if (!r.rows.length) throw new NotFoundException('Saved location not found');
    return this.map(r.rows[0]);
  }

  async remove(userId: string, id: string) {
    const customerId = await this.customerId(userId);
    const r = await this.db.query(
      `UPDATE saved_locations SET is_active = false
       WHERE id = $1 AND customer_id = $2 AND is_active = true
       RETURNING id`,
      [id, customerId],
    );
    if (!r.rows.length) throw new NotFoundException('Saved location not found');
    return { success: true };
  }
}