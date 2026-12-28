import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

const CITY_ALIASES: Record<string, string> = {
  hyd: 'Hyderabad',
  hyderabad: 'Hyderabad',
  blr: 'Bangalore',
  bangalore: 'Bangalore',
  bengaluru: 'Bangalore',
  amd: 'Ahmedabad',
  ahmedabad: 'Ahmedabad',
  bom: 'Mumbai',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  del: 'Delhi',
  delhi: 'Delhi',
  ncr: 'Delhi',
  maa: 'Chennai',
  chennai: 'Chennai',
  madras: 'Chennai',
  ccu: 'Kolkata',
  kolkata: 'Kolkata',
  calcutta: 'Kolkata',
  pnq: 'Pune',
  pune: 'Pune',
  vzg: 'Vizag',
  vtz: 'Vizag',
  vizag: 'Vizag',
  visakhapatnam: 'Vizag',
  snp: 'Sonepat',
  sonepat: 'Sonepat',
  sonipat: 'Sonepat',
};

export function normalizeCityName(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (CITY_ALIASES[cleaned]) return CITY_ALIASES[cleaned];
  return cleaned
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

@Injectable()
export class ExchangeService {
  constructor(private readonly db: DatabaseService) {}

  private async ensureNotBlacklisted(userId: string) {
    const res = await this.db.query(
      `SELECT is_blacklisted, blacklist_reason
       FROM vendor_profiles
       WHERE user_id = $1
       LIMIT 1`,
      [userId],
    );
    if (res.rows[0]?.is_blacklisted) {
      throw new ForbiddenException(
        `Your account is blacklisted: ${res.rows[0].blacklist_reason || 'Policy violation'}`,
      );
    }
  }

  private async getOrCreateVendorProfileId(userId: string): Promise<string> {
    const existing = await this.db.query(
      `SELECT id, is_blacklisted, blacklist_reason
       FROM vendor_profiles
       WHERE user_id = $1
       LIMIT 1`,
      [userId],
    );
    if (existing.rows.length > 0) {
      if (existing.rows[0].is_blacklisted) {
        throw new ForbiddenException(
          `Your account is blacklisted: ${existing.rows[0].blacklist_reason || 'Policy violation'}`,
        );
      }
      return existing.rows[0].id;
    }

    const userRes = await this.db.query(
      `SELECT partner_role FROM users WHERE id = $1 LIMIT 1`,
      [userId],
    );
    const role = String(userRes.rows[0]?.partner_role || '').toUpperCase();
    const vendorType =
      role === 'FLEET_OWNER'
        ? 'fleet_owner'
        : role === 'OWNER_CUM_DRIVER'
          ? 'driver_cum_owner'
          : '3pl_agent';

    const inserted = await this.db.query(
      `INSERT INTO vendor_profiles (user_id, vendor_type)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET vendor_type = EXCLUDED.vendor_type
       RETURNING id`,
      [userId, vendorType],
    );
    return inserted.rows[0].id;
  }

  async createPost(
    userId: string,
    body: {
      postType: 'need_truck' | 'free_truck';
      originCity: string;
      destinationCity?: string;
      preferredDirection?: string;
      vehicleSizeFt: number;
      capacityMt?: number;
      requiredTempC?: number;
      timeWindowNote?: string;
    },
  ) {
    await this.ensureNotBlacklisted(userId);

    const postType = body?.postType;
    if (postType !== 'need_truck' && postType !== 'free_truck') {
      throw new BadRequestException(
        'postType must be need_truck or free_truck',
      );
    }

    const originCity = normalizeCityName(body?.originCity);
    if (!originCity) {
      throw new BadRequestException('originCity is required');
    }

    const vehicleSizeFt = Number(body?.vehicleSizeFt);
    if (!vehicleSizeFt || vehicleSizeFt <= 0) {
      throw new BadRequestException('vehicleSizeFt must be a positive number');
    }

    const destinationCity = normalizeCityName(body?.destinationCity);

    const res = await this.db.query(
      `INSERT INTO load_and_truck_posts (
         posted_by_user_id,
         post_type,
         origin_city,
         destination_city,
         preferred_direction,
         vehicle_size_ft,
         capacity_mt,
         required_temp_c,
         time_window_note,
         status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'open')
       RETURNING *`,
      [
        userId,
        postType,
        originCity,
        destinationCity,
        body?.preferredDirection?.trim() || null,
        vehicleSizeFt,
        body?.capacityMt != null ? Number(body.capacityMt) : null,
        body?.requiredTempC != null ? Number(body.requiredTempC) : null,
        body?.timeWindowNote?.trim() || null,
      ],
    );

    return {
      success: true,
      data: res.rows[0],
    };
  }

  async listPosts(
    userId: string,
    query: {
      postType?: string;
      originCity?: string;
      vehicleSizeFt?: string;
      capacityMt?: string;
      requiredTempC?: string;
      mine?: string;
    },
  ) {
    const conditions: string[] = [];
    const params: any[] = [];

    if (query.mine === 'true') {
      params.push(userId);
      conditions.push(`p.posted_by_user_id = $${params.length}`);
    } else {
      conditions.push(`p.status = 'open'`);
    }

    if (query.postType === 'need_truck' || query.postType === 'free_truck') {
      params.push(query.postType);
      conditions.push(`p.post_type = $${params.length}`);
    }

    const normCity = normalizeCityName(query.originCity);
    if (normCity) {
      params.push(normCity);
      conditions.push(`LOWER(p.origin_city) = LOWER($${params.length})`);
    }

    if (query.vehicleSizeFt && Number(query.vehicleSizeFt) > 0) {
      params.push(Number(query.vehicleSizeFt));
      conditions.push(`p.vehicle_size_ft = $${params.length}`);
    }

    if (query.capacityMt && Number(query.capacityMt) > 0) {
      params.push(Number(query.capacityMt));
      conditions.push(
        `(p.capacity_mt IS NULL OR p.capacity_mt <= $${params.length})`,
      );
    }

    if (
      query.requiredTempC !== undefined &&
      query.requiredTempC !== '' &&
      !Number.isNaN(Number(query.requiredTempC))
    ) {
      params.push(Number(query.requiredTempC));
      conditions.push(
        `(p.required_temp_c IS NULL OR ABS(p.required_temp_c - $${params.length}) <= 4)`,
      );
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Never expose poster mobile_number in open feed
    const res = await this.db.query(
      `SELECT
         p.id,
         p.posted_by_user_id,
         p.post_type,
         p.origin_city,
         p.destination_city,
         p.preferred_direction,
         p.vehicle_size_ft,
         p.capacity_mt,
         p.required_temp_c,
         p.time_window_note,
         p.status,
         p.closed_at,
         p.created_at,
         COALESCE(NULLIF(u.full_name, ''), 'Zoopp Partner') AS poster_name,
         COALESCE(u.partner_role, u.role::text) AS poster_role,
         (SELECT COUNT(*)::int FROM ad_hoc_bids b WHERE b.post_id = p.id) AS bid_count
       FROM load_and_truck_posts p
       JOIN users u ON u.id = p.posted_by_user_id
       ${whereSql}
       ORDER BY p.created_at DESC
       LIMIT 100`,
      params,
    );

    return {
      success: true,
      data: res.rows,
    };
  }

  async closePost(userId: string, postId: string) {
    const res = await this.db.query(
      `UPDATE load_and_truck_posts
       SET status = 'closed', closed_at = NOW()
       WHERE id = $1 AND posted_by_user_id = $2
       RETURNING *`,
      [postId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Post not found or you are not the owner');
    }
    return {
      success: true,
      data: res.rows[0],
    };
  }

  async submitBid(
    userId: string,
    postId: string,
    body: { quotedPrice: number },
  ) {
    const vendorId = await this.getOrCreateVendorProfileId(userId);
    const quotedPrice = Number(body?.quotedPrice);
    if (!quotedPrice || quotedPrice <= 0) {
      throw new BadRequestException('quotedPrice must be greater than 0');
    }

    const postRes = await this.db.query(
      `SELECT id, posted_by_user_id, status
       FROM load_and_truck_posts
       WHERE id = $1
       LIMIT 1`,
      [postId],
    );
    if (postRes.rows.length === 0) {
      throw new NotFoundException('Load/truck post not found');
    }
    const post = postRes.rows[0];
    if (post.status !== 'open') {
      throw new BadRequestException('This post is already closed/booked');
    }
    if (post.posted_by_user_id === userId) {
      throw new BadRequestException('You cannot bid on your own post');
    }

    const commissionPct = 10.0;
    const bidRes = await this.db.query(
      `INSERT INTO ad_hoc_bids (post_id, vendor_id, quoted_price, zoopp_commission_pct, status)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING *`,
      [postId, vendorId, quotedPrice, commissionPct],
    );

    const row = bidRes.rows[0];
    const clientQuotePrice = Number(
      (quotedPrice * (1 + commissionPct / 100)).toFixed(2),
    );

    return {
      success: true,
      data: {
        ...row,
        clientQuotePrice,
      },
    };
  }

  async listBidsForPost(userId: string, postId: string) {
    const postRes = await this.db.query(
      `SELECT id, posted_by_user_id, status FROM load_and_truck_posts WHERE id = $1 LIMIT 1`,
      [postId],
    );
    if (postRes.rows.length === 0) {
      throw new NotFoundException('Post not found');
    }
    const isPoster = postRes.rows[0].posted_by_user_id === userId;

    const bidsRes = await this.db.query(
      `SELECT
         b.id,
         b.post_id,
         b.vendor_id,
         b.quoted_price,
         b.zoopp_commission_pct,
         ROUND(b.quoted_price * (1 + b.zoopp_commission_pct / 100.0), 2) AS client_quote_price,
         b.status,
         b.created_at,
         COALESCE(NULLIF(u.full_name, ''), 'Vendor') AS vendor_name,
         vp.vendor_type,
         CASE
           WHEN b.status = 'accepted' THEN u.mobile_number
           ELSE NULL
         END AS unlocked_phone
       FROM ad_hoc_bids b
       JOIN vendor_profiles vp ON vp.id = b.vendor_id
       JOIN users u ON u.id = vp.user_id
       WHERE b.post_id = $1
         AND ($2::boolean = TRUE OR vp.user_id = $3)
       ORDER BY b.quoted_price ASC, b.created_at ASC`,
      [postId, isPoster, userId],
    );

    return {
      success: true,
      data: bidsRes.rows,
    };
  }

  async acceptBid(userId: string, bidId: string) {
    const bidRes = await this.db.query(
      `SELECT b.id, b.post_id, b.vendor_id, b.quoted_price, b.zoopp_commission_pct,
              p.posted_by_user_id, p.status AS post_status,
              u.mobile_number AS vendor_phone, u.full_name AS vendor_name
       FROM ad_hoc_bids b
       JOIN load_and_truck_posts p ON p.id = b.post_id
       JOIN vendor_profiles vp ON vp.id = b.vendor_id
       JOIN users u ON u.id = vp.user_id
       WHERE b.id = $1
       LIMIT 1`,
      [bidId],
    );

    if (bidRes.rows.length === 0) {
      throw new NotFoundException('Bid not found');
    }
    const row = bidRes.rows[0];
    if (row.posted_by_user_id !== userId) {
      throw new ForbiddenException('Only the post owner can accept a quote');
    }
    if (row.post_status !== 'open') {
      throw new BadRequestException('This post is already booked/closed');
    }

    await this.db.query('BEGIN');
    try {
      await this.db.query(
        `UPDATE ad_hoc_bids SET status = 'accepted' WHERE id = $1`,
        [bidId],
      );
      await this.db.query(
        `UPDATE ad_hoc_bids SET status = 'rejected' WHERE post_id = $1 AND id <> $2`,
        [row.post_id, bidId],
      );
      await this.db.query(
        `UPDATE load_and_truck_posts
         SET status = 'booked', closed_at = NOW()
         WHERE id = $1`,
        [row.post_id],
      );
      await this.db.query('COMMIT');
    } catch (err) {
      await this.db.query('ROLLBACK');
      throw err;
    }

    return {
      success: true,
      message: 'Quote accepted and post auto-closed. Contact unlocked.',
      data: {
        bidId: row.id,
        postId: row.post_id,
        postStatus: 'booked',
        vendorName: row.vendor_name,
        vendorPhone: row.vendor_phone,
        quotedPrice: Number(row.quoted_price),
        zooppCommissionPct: Number(row.zoopp_commission_pct),
      },
    };
  }

  async setVendorBlacklist(
    targetUserId: string,
    body: { isBlacklisted: boolean; reason?: string },
  ) {
    const isBlacklisted = Boolean(body?.isBlacklisted);
    const reason = body?.reason?.trim() || null;

    const res = await this.db.query(
      `UPDATE vendor_profiles
       SET is_blacklisted = $2,
           blacklist_reason = CASE WHEN $2 THEN $3 ELSE NULL END,
           blacklisted_at = CASE WHEN $2 THEN NOW() ELSE NULL END
       WHERE user_id = $1
       RETURNING *`,
      [targetUserId, isBlacklisted, reason],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException('Vendor profile not found for user');
    }

    return {
      success: true,
      data: res.rows[0],
    };
  }

  async sendPostMessage(
    userId: string,
    postId: string,
    body: { messageText: string },
  ) {
    await this.ensureNotBlacklisted(userId);
    const text = body?.messageText?.trim();
    if (!text) {
      throw new BadRequestException('messageText is required');
    }

    const postRes = await this.db.query(
      `SELECT id FROM load_and_truck_posts WHERE id = $1 LIMIT 1`,
      [postId],
    );
    if (postRes.rows.length === 0) {
      throw new NotFoundException('Load/truck post not found');
    }

    const res = await this.db.query(
      `INSERT INTO exchange_post_messages (post_id, sender_user_id, message_text)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [postId, userId, text],
    );
    return { success: true, data: res.rows[0] };
  }

  async listPostMessages(postId: string) {
    const res = await this.db.query(
      `SELECT
         m.id,
         m.post_id,
         m.sender_user_id,
         m.message_text,
         m.sent_at,
         COALESCE(NULLIF(u.full_name, ''), 'Zoopp Partner') AS sender_name,
         COALESCE(u.partner_role, u.role::text) AS sender_role
       FROM exchange_post_messages m
       JOIN users u ON u.id = m.sender_user_id
       WHERE m.post_id = $1
       ORDER BY m.sent_at ASC`,
      [postId],
    );
    return { success: true, data: res.rows };
  }

  async assignBidVehicleDriver(
    userId: string,
    bidId: string,
    body: { vehicleNumber: string; driverName: string; driverPhone: string },
  ) {
    const vehicleNumber = body?.vehicleNumber?.trim().toUpperCase();
    const driverName = body?.driverName?.trim();
    const driverPhone = body?.driverPhone?.trim();

    if (!vehicleNumber || !driverName || !driverPhone) {
      throw new BadRequestException(
        'vehicleNumber, driverName, and driverPhone are required',
      );
    }

    const res = await this.db.query(
      `UPDATE ad_hoc_bids b
       SET assigned_vehicle_number = $2,
           assigned_driver_name = $3,
           assigned_driver_phone = $4
       FROM vendor_profiles vp
       WHERE b.id = $1
         AND b.vendor_id = vp.id
         AND vp.user_id = $5
         AND b.status = 'accepted'
       RETURNING b.*`,
      [bidId, vehicleNumber, driverName, driverPhone, userId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException(
        'Accepted bid not found for your vendor account',
      );
    }

    return { success: true, data: res.rows[0] };
  }
}
