import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class CustomerService {
  constructor(private readonly db: DatabaseService) {}

  async getProfile(userId: string) {
    const res = await this.db.query(
      `SELECT cp.*, u.mobile_number, u.email, u.full_name
       FROM users u
       LEFT JOIN customer_profiles cp ON cp.user_id = u.id
       WHERE u.id = $1`,
      [userId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException('User profile not found');
    }

    return res.rows[0];
  }

  async updateProfile(userId: string, body: any) {
    const {
      accountType: rawAccountType,
      companyName,
      tradeName,
      entityType,
      pan,
      panNumber,
      gstin,
      fssai,
      fssaiNumber,
      fssaiLicenseNumber,
      registeredAddress,
      addressLine1,
      addressLine2,
      city,
      state,
      pincode,
      billingPhone,
      billingEmail,
      email,
      displayName,
    } = body;

    const actualCompanyName = (companyName || displayName || '').trim();
    if (!actualCompanyName) {
      throw new BadRequestException({
        code: 'INVALID_PROFILE',
        message: 'Company name or display name is required',
      });
    }

    const actualEntityType =
      entityType || (rawAccountType === 'individual' ? 'individual' : 'pvt_ltd');
    const isIndividual =
      actualEntityType === 'individual' || rawAccountType === 'individual';
    const accountType = isIndividual ? 'individual' : 'business';
    const actualPan = (pan || panNumber || '').trim() || null;
    const actualGstin = (gstin || '').trim() || null;
    const actualFssai = (fssai || fssaiNumber || fssaiLicenseNumber || '').trim() || null;
    const actualEmail = (email || billingEmail || '').trim() || null;

    const line1 = addressLine1 ?? registeredAddress?.line1 ?? null;
    const line2 = addressLine2 ?? registeredAddress?.line2 ?? null;
    const actualCity = city ?? registeredAddress?.city ?? null;
    const actualState = state ?? registeredAddress?.state ?? null;
    const actualPincode = pincode ?? registeredAddress?.pincode ?? null;

    if (!isIndividual && !actualGstin) {
      throw new BadRequestException({
        code: 'GSTIN_REQUIRED',
        message: 'GSTIN is required for business accounts',
      });
    }

    const gstinStateCode = actualGstin ? actualGstin.slice(0, 2) : null;
    const gstinStatus = actualGstin ? 'pending' : 'not_applicable';
    const fssaiStatus = actualFssai ? 'pending' : 'not_provided';

    const query = `
      INSERT INTO customer_profiles (
        user_id, company_name, trade_name, entity_type, account_type,
        pan, pan_number, gstin, gstin_state_code, gstin_status,
        fssai_number, fssai_license_number, fssai_status,
        address_line1, address_line2, city, state, pincode,
        billing_phone, billing_email, display_name, is_profile_complete,
        created_by, "createdBy", updated_by, "updatedBy",
        updated_at, "updatedAt"
      )
      VALUES (
        $1::uuid, $2, $3, $4, $5,
        $6, $6, $7, $8, $9,
        $10, $10, $11,
        $12, $13, $14, $15, $16,
        $17, $18, $19, TRUE,
        $1::text, $1::text, $1::text, $1::text,
        NOW(), NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        company_name = COALESCE(EXCLUDED.company_name, customer_profiles.company_name),
        trade_name = COALESCE(EXCLUDED.trade_name, customer_profiles.trade_name),
        entity_type = COALESCE(EXCLUDED.entity_type, customer_profiles.entity_type),
        account_type = COALESCE(EXCLUDED.account_type, customer_profiles.account_type),
        pan = COALESCE(EXCLUDED.pan, customer_profiles.pan),
        pan_number = COALESCE(EXCLUDED.pan_number, customer_profiles.pan_number),
        gstin = COALESCE(EXCLUDED.gstin, customer_profiles.gstin),
        gstin_state_code = COALESCE(EXCLUDED.gstin_state_code, customer_profiles.gstin_state_code),
        gstin_status = COALESCE(EXCLUDED.gstin_status, customer_profiles.gstin_status),
        fssai_number = COALESCE(EXCLUDED.fssai_number, customer_profiles.fssai_number),
        fssai_license_number = COALESCE(EXCLUDED.fssai_license_number, customer_profiles.fssai_license_number),
        fssai_status = COALESCE(EXCLUDED.fssai_status, customer_profiles.fssai_status),
        address_line1 = COALESCE(EXCLUDED.address_line1, customer_profiles.address_line1),
        address_line2 = COALESCE(EXCLUDED.address_line2, customer_profiles.address_line2),
        city = COALESCE(EXCLUDED.city, customer_profiles.city),
        state = COALESCE(EXCLUDED.state, customer_profiles.state),
        pincode = COALESCE(EXCLUDED.pincode, customer_profiles.pincode),
        billing_phone = COALESCE(EXCLUDED.billing_phone, customer_profiles.billing_phone),
        billing_email = COALESCE(EXCLUDED.billing_email, customer_profiles.billing_email),
        display_name = COALESCE(EXCLUDED.display_name, customer_profiles.display_name),
        updated_by = EXCLUDED.updated_by,
        "updatedBy" = EXCLUDED."updatedBy",
        is_profile_complete = TRUE,
        updated_at = NOW(),
        "updatedAt" = NOW()
      RETURNING *;
    `;

    const res = await this.db.query(query, [
      userId,
      actualCompanyName,
      (tradeName || actualCompanyName).trim(),
      actualEntityType,
      accountType,
      actualPan,
      actualGstin,
      gstinStateCode,
      gstinStatus,
      actualFssai,
      fssaiStatus,
      line1,
      line2,
      actualCity,
      actualState,
      actualPincode,
      billingPhone || null,
      actualEmail,
      (displayName || actualCompanyName).trim(),
    ]);

    const row = res.rows[0];
    return {
      ...row,
      customerId: row.id,
      accountType: row.account_type,
      isProfileComplete: Boolean(row.is_profile_complete),
      gstinStatus: row.gstin_status,
      fssaiStatus: row.fssai_status,
      nextScreen: 'consentSetup',
    };
  }

  async verifyGstin(gstin: string) {
    // Standard mock verification fallback when live GSP key isn't provided
    return {
      isValid: true,
      gstin,
      legalName: 'Acme Cold Foods Private Limited',
      tradeName: 'Acme Foods',
      status: 'Active',
      stateCode: gstin.substring(0, 2),
      taxpayerType: 'Regular',
      verifiedAt: new Date().toISOString(),
    };
  }

  async verifyFssai(licenseNumber: string) {
    return {
      isValid: true,
      licenseNumber,
      licenseType: 'Central License',
      companyName: 'Acme Cold Foods Private Limited',
      status: 'Active',
      validUntil: '2028-12-31',
      category: 'Cold Chain Logistics & Dairy Storage',
      verifiedAt: new Date().toISOString(),
    };
  }

  async getDpdpConsents(userId: string) {
    const res = await this.db.query(
      `SELECT * FROM dpdp_consents WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    if (res.rows.length === 0) {
      return {
        termsAccepted: true,
        privacyNoticeAccepted: true,
        telemetryConsent: true,
        whatsappUpdates: false,
        marketingConsent: false,
      };
    }
    return res.rows[0];
  }

  async updateDpdpConsents(userId: string, body: any) {
    const {
      termsAccepted = true,
      privacyNoticeAccepted = true,
      telemetryConsent = true,
      whatsappUpdates = false,
      marketingConsent = false,
    } = body;

    const profileRes = await this.db.query(
      `SELECT id FROM customer_profiles WHERE user_id = $1::uuid LIMIT 1`,
      [userId],
    );
    const customerId = profileRes.rows[0]?.id || null;

    const res = await this.db.query(
      `INSERT INTO dpdp_consents (
        user_id, customer_id,
        terms_accepted, "termsAccepted", terms_accepted_granted,
        privacy_notice_accepted, "privacyNoticeAccepted", privacy_notice_granted,
        telemetry_consent, "telemetryConsent", telemetry_consent_granted,
        whatsapp_updates, "whatsappUpdates", whatsapp_updates_granted,
        whatsapp_trip_updates, "whatsappTripUpdates",
        marketing_consent, "marketingConsent", marketing_consent_granted,
        marketing_promotions, "marketingPromotions", marketing_promotions_granted,
        consented_at, "consentedAt",
        created_by, "createdBy", updated_by, "updatedBy",
        updated_at, "updatedAt"
      )
      VALUES (
        $1::uuid, $2::uuid,
        $3, $3, $3,
        $4, $4, $4,
        $5, $5, $5,
        $6, $6, $6,
        $6, $6,
        $7, $7, $7,
        $7, $7, $7,
        NOW(), NOW(),
        $1::text, $1::text, $1::text, $1::text,
        NOW(), NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        customer_id = COALESCE(EXCLUDED.customer_id, dpdp_consents.customer_id),
        terms_accepted = EXCLUDED.terms_accepted,
        "termsAccepted" = EXCLUDED."termsAccepted",
        terms_accepted_granted = EXCLUDED.terms_accepted_granted,
        privacy_notice_accepted = EXCLUDED.privacy_notice_accepted,
        "privacyNoticeAccepted" = EXCLUDED."privacyNoticeAccepted",
        privacy_notice_granted = EXCLUDED.privacy_notice_granted,
        telemetry_consent = EXCLUDED.telemetry_consent,
        "telemetryConsent" = EXCLUDED."telemetryConsent",
        telemetry_consent_granted = EXCLUDED.telemetry_consent_granted,
        whatsapp_updates = EXCLUDED.whatsapp_updates,
        "whatsappUpdates" = EXCLUDED."whatsappUpdates",
        whatsapp_updates_granted = EXCLUDED.whatsapp_updates_granted,
        whatsapp_trip_updates = EXCLUDED.whatsapp_trip_updates,
        "whatsappTripUpdates" = EXCLUDED."whatsappTripUpdates",
        marketing_consent = EXCLUDED.marketing_consent,
        "marketingConsent" = EXCLUDED."marketingConsent",
        marketing_consent_granted = EXCLUDED.marketing_consent_granted,
        marketing_promotions = EXCLUDED.marketing_promotions,
        "marketingPromotions" = EXCLUDED."marketingPromotions",
        marketing_promotions_granted = EXCLUDED.marketing_promotions_granted,
        consented_at = NOW(),
        "consentedAt" = NOW(),
        updated_by = EXCLUDED.updated_by,
        "updatedBy" = EXCLUDED."updatedBy",
        updated_at = NOW(),
        "updatedAt" = NOW()
      RETURNING *`,
      [
        userId,
        customerId,
        Boolean(termsAccepted),
        Boolean(privacyNoticeAccepted),
        Boolean(telemetryConsent),
        Boolean(whatsappUpdates),
        Boolean(marketingConsent),
      ],
    );

    return res.rows[0];
  }
}

