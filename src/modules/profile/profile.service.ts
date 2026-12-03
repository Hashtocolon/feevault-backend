import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class ProfileService {
  constructor(private readonly db: DatabaseService) {}

  async getMyProfile(userId: string) {
    if (!userId) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Invalid user token or user id missing',
      });
    }

    const result = await this.db.query(
      `SELECT u.id, u.mobile_number, u.role, u.is_active,
              cp.id AS customer_id,
              cp.account_type, cp.entity_type,
              cp.company_name, cp.trade_name, cp.display_name,
              cp.billing_email, cp.billing_phone,
              cp.gstin, cp.gstin_status,
              cp.pan, cp.pan_number,
              cp.fssai_number, cp.fssai_license_number, cp.fssai_status,
              cp.address_line1, cp.address_line2, cp.city, cp.state, cp.pincode,
              cp.is_profile_complete, cp.created_at
       FROM users u
       LEFT JOIN customer_profiles cp ON cp.user_id = u.id
       WHERE u.id::text = $1`,
      [userId],
    );

    if (!result.rows.length) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: `User profile with ID ${userId} not found`,
      });
    }

    const r = result.rows[0];
    return {
      id: r.id,
      customerId: r.customer_id || null,
      mobileNumber: r.mobile_number,
      email: r.billing_email || null,
      displayName: r.display_name || null,
      companyName: r.company_name || null,
      entityType: r.entity_type || null,
      accountType: r.account_type || (r.entity_type === 'individual' ? 'individual' : 'business'),
      gstin: r.gstin || null,
      pan: r.pan || r.pan_number || null,
      fssaiNumber: r.fssai_number || r.fssai_license_number || null,
      registeredAddress: r.address_line1
        ? {
            line1: r.address_line1,
            line2: r.address_line2 || null,
            city: r.city || null,
            state: r.state || null,
            pincode: r.pincode || null,
          }
        : null,
      preferredLanguage: 'en',
      isProfileComplete: Boolean(r.is_profile_complete),
      status: r.is_active ? 'active' : 'inactive',
    };
  }
}
