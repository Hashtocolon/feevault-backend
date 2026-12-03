import { Injectable, BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../../database/database.service';

const DOCUMENT_VERSION = 'v1.2';

@Injectable()
export class ConsentService {
  constructor(private readonly db: DatabaseService) {}

  async getConsents(userId: string) {
    if (!userId) {
      return {
        documentVersion: DOCUMENT_VERSION,
        consents: [
          { purpose: 'terms', granted: false, mandatory: true },
          { purpose: 'privacy', granted: false, mandatory: true },
          { purpose: 'telemetry', granted: false, mandatory: true },
          { purpose: 'whatsapp', granted: false, mandatory: false },
          { purpose: 'marketing', granted: false, mandatory: false },
        ],
      };
    }

    const result = await this.db.query(
      `SELECT * FROM dpdp_consents WHERE user_id = $1::uuid LIMIT 1`,
      [userId],
    );
    const consent = result.rows[0] || null;

    return {
      documentVersion: consent?.consent_version || DOCUMENT_VERSION,
      consents: [
        {
          purpose: 'terms',
          granted: consent ? Boolean(consent.terms_accepted) : false,
          mandatory: true,
        },
        {
          purpose: 'privacy',
          granted: consent ? Boolean(consent.privacy_notice_accepted) : false,
          mandatory: true,
        },
        {
          purpose: 'telemetry',
          granted: consent
            ? Boolean(consent.telemetry_consent ?? consent.iot_telematics_tracking_granted)
            : false,
          mandatory: true,
        },
        {
          purpose: 'whatsapp',
          granted: consent
            ? Boolean(consent.whatsapp_updates ?? consent.whatsapp_updates_granted)
            : false,
          mandatory: false,
        },
        {
          purpose: 'marketing',
          granted: consent
            ? Boolean(consent.marketing_consent ?? consent.marketing_promotions_granted)
            : false,
          mandatory: false,
        },
      ],
    };
  }

  async saveConsents(
    body: any,
    userId: string,
    ipAddress?: string | null,
    userAgent?: string | null,
  ) {
    const {
      documentVersion = DOCUMENT_VERSION,
      termsAccepted,
      privacyNoticeAccepted,
      telemetryConsent,
      whatsappUpdates = false,
      marketingConsent = false,
      deviceId,
    } = body;

    if (
      termsAccepted !== true ||
      privacyNoticeAccepted !== true ||
      telemetryConsent !== true
    ) {
      throw new BadRequestException({
        code: 'MANDATORY_CONSENT_REQUIRED',
        message: 'Terms, Privacy Policy, and Telemetry tracking must be accepted to proceed.',
      });
    }

    const profileRes = await this.db.query(
      `SELECT id FROM customer_profiles WHERE user_id = $1::uuid LIMIT 1`,
      [userId],
    );
    const customerId = profileRes.rows[0]?.id || null;
    const ipHash = ipAddress
      ? crypto.createHash('sha256').update(ipAddress).digest('hex')
      : null;
    const effectiveDeviceId = deviceId ? String(deviceId).trim() : null;

    const res = await this.db.query(
      `INSERT INTO dpdp_consents (
        user_id, customer_id, consent_version, "consentVersion",
        terms_accepted, "termsAccepted", terms_accepted_granted,
        privacy_notice_accepted, "privacyNoticeAccepted", privacy_notice_granted,
        telemetry_consent, "telemetryConsent", telemetry_consent_granted, iot_telematics_tracking_granted,
        whatsapp_updates, "whatsappUpdates", whatsapp_updates_granted,
        whatsapp_trip_updates, "whatsappTripUpdates",
        marketing_consent, "marketingConsent", marketing_consent_granted,
        marketing_promotions, "marketingPromotions", marketing_promotions_granted,
        device_id, "deviceId", ip_address, "ipAddress", ip_hash, user_agent, "userAgent",
        consented_at, "consentedAt",
        created_by, "createdBy", updated_by, "updatedBy",
        updated_at, "updatedAt"
      )
      VALUES (
        $1::uuid, $2::uuid, $3, $3,
        $4, $4, $4,
        $5, $5, $5,
        $6, $6, $6, $6,
        $7, $7, $7,
        $7, $7,
        $8, $8, $8,
        $8, $8, $8,
        $9, $9, $10, $10, $11, $12, $12,
        NOW(), NOW(),
        $1::text, $1::text, $1::text, $1::text,
        NOW(), NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        customer_id = COALESCE(EXCLUDED.customer_id, dpdp_consents.customer_id),
        consent_version = EXCLUDED.consent_version,
        "consentVersion" = EXCLUDED."consentVersion",
        terms_accepted = EXCLUDED.terms_accepted,
        "termsAccepted" = EXCLUDED."termsAccepted",
        terms_accepted_granted = EXCLUDED.terms_accepted_granted,
        privacy_notice_accepted = EXCLUDED.privacy_notice_accepted,
        "privacyNoticeAccepted" = EXCLUDED."privacyNoticeAccepted",
        privacy_notice_granted = EXCLUDED.privacy_notice_granted,
        telemetry_consent = EXCLUDED.telemetry_consent,
        "telemetryConsent" = EXCLUDED."telemetryConsent",
        telemetry_consent_granted = EXCLUDED.telemetry_consent_granted,
        iot_telematics_tracking_granted = EXCLUDED.iot_telematics_tracking_granted,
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
        device_id = COALESCE(EXCLUDED.device_id, dpdp_consents.device_id),
        "deviceId" = COALESCE(EXCLUDED."deviceId", dpdp_consents."deviceId"),
        ip_address = COALESCE(EXCLUDED.ip_address, dpdp_consents.ip_address),
        "ipAddress" = COALESCE(EXCLUDED."ipAddress", dpdp_consents."ipAddress"),
        ip_hash = COALESCE(EXCLUDED.ip_hash, dpdp_consents.ip_hash),
        user_agent = COALESCE(EXCLUDED.user_agent, dpdp_consents.user_agent),
        "userAgent" = COALESCE(EXCLUDED."userAgent", dpdp_consents."userAgent"),
        consented_at = NOW(),
        "consentedAt" = NOW(),
        updated_by = EXCLUDED.updated_by,
        "updatedBy" = EXCLUDED."updatedBy",
        updated_at = NOW(),
        "updatedAt" = NOW()
      RETURNING id, consented_at, consent_version, device_id`,
      [
        userId,
        customerId,
        documentVersion,
        true,
        true,
        true,
        Boolean(whatsappUpdates),
        Boolean(marketingConsent),
        effectiveDeviceId,
        ipAddress || null,
        ipHash,
        userAgent || null,
      ],
    );

    const row = res.rows[0];
    return {
      consentRecordId: row.id,
      capturedAt: row.consented_at,
      documentVersion: row.consent_version || documentVersion,
      deviceId: row.device_id || effectiveDeviceId,
      allMandatoryAccepted: true,
      whatsappUpdates: Boolean(whatsappUpdates),
      marketingConsent: Boolean(marketingConsent),
      nextScreen: 'home',
    };
  }
}
