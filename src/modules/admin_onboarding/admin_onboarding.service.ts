
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import { DatabaseService } from '../../database/database.service';

import { VerificationDecisionDto } from './dto/verification-decision.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { CreatePartnerDto } from './dto/create-partner.dto';

@Injectable()
export class AdminOnboardingService {
  constructor(private readonly db: DatabaseService) {}

  // API 3.1 - Verification Queue (Real Driver KYC & Vehicle Onboarding)
  async getVerificationQueue(
    _queue?: string,
    _priority?: string,
  ) {
    const result = await this.db.query(
      `SELECT
        d.id AS driver_id,
        d.user_id,
        COALESCE(NULLIF(u.full_name, ''), NULLIF(d.full_name, ''), 'Driver') AS applicant,
        COALESCE(NULLIF(u.mobile_number, ''), NULLIF(u.phone, ''), d.mobile_number, '—') AS phone,
        COALESCE(d.partner_role, u.role::text, 'OWNER_CUM_DRIVER') AS partner_role,
        d.kyc_status AS driver_kyc_status,
        d.avatar_url,
        d.created_at,
        d.updated_at,
        dp.pan_number,
        dp.dl_number,
        dp.dl_expiry_date,
        dp.aadhaar_front_photo_url,
        dp.dl_front_photo_url,
        dp.dl_back_photo_url,
        v.registration_number AS vehicle_number,
        COALESCE(v.vehicle_class_code_str, v.vehicle_class::text) AS vehicle_class,
        v.rc_doc_url,
        v.insurance_doc_url,
        v.calibration_cert_url,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'section', r.section,
                'status', r.verification_status,
                'remarks', COALESCE(r.admin_remarks, r.remarks)
              )
            )
            FROM public.driver_onboarding_reviews r
            WHERE r.user_id = d.user_id
          ),
          '[]'::json
        ) AS sections_json
       FROM public.drivers d
       LEFT JOIN public.users u ON u.id = d.user_id
       LEFT JOIN public.driver_profiles dp ON dp.user_id = d.user_id
       LEFT JOIN LATERAL (
         SELECT registration_number, vehicle_class_code_str, vehicle_class, rc_doc_url, insurance_doc_url, calibration_cert_url
         FROM public.vehicles
         WHERE id = d.assigned_vehicle_id OR owner_user_id = d.user_id
         ORDER BY updated_at DESC NULLS LAST
         LIMIT 1
       ) v ON TRUE
       ORDER BY d.updated_at DESC NULLS LAST, d.created_at DESC
       LIMIT 50`,
    );

    const required = ['personalKyc', 'vehicleKyc', 'hygieneReefer', 'bankPennyDrop', 'backgroundCheck'];

    return result.rows.map((row: any) => {
      const is3PL = String(row.partner_role || '').toUpperCase() === 'AGGREGATOR';
      const rowRequired = is3PL
        ? ['personalKyc', 'bankPennyDrop', 'backgroundCheck']
        : required;
      const secs = Array.isArray(row.sections_json) ? row.sections_json : [];
      const secMap = new Map<string, any>(secs.map((s: any) => [s.section, s]));
      const submittedFallback: Record<string, boolean> = {
        personalKyc: Boolean(row.pan_number || row.aadhaar_front_photo_url || row.dl_number),
        vehicleKyc: Boolean(row.vehicle_number || row.rc_doc_url),
        hygieneReefer: Boolean(row.calibration_cert_url || String(row.driver_kyc_status || '').toUpperCase() === 'SUBMITTED'),
        bankPennyDrop: String(row.driver_kyc_status || '').toUpperCase() === 'SUBMITTED',
        backgroundCheck: String(row.driver_kyc_status || '').toUpperCase() === 'SUBMITTED',
      };
      const sections = rowRequired.map((key) => {
        const rawStatus = secMap.get(key)?.status;
        const resolved = rawStatus
          ? String(rawStatus).toUpperCase()
          : submittedFallback[key]
            ? 'SUBMITTED'
            : 'PENDING';
        return {
          section: key,
          status: resolved,
          remarks: secMap.get(key)?.remarks || null,
        };
      });

      const allVerified = sections.every((s) => s.status === 'VERIFIED') || String(row.driver_kyc_status || '').toUpperCase() === 'VERIFIED';
      const anyRejected = sections.some((s) => s.status === 'REJECTED') || String(row.driver_kyc_status || '').toUpperCase() === 'REJECTED';
      const status = allVerified ? 'VERIFIED' : anyRejected ? 'REJECTED' : 'PENDING_REVIEW';

      return {
        id: row.user_id,
        driverId: row.driver_id,
        queue: 'PARTNER_DOCS',
        applicant: row.applicant,
        phone: row.phone,
        partnerRole: row.partner_role,
        referenceNumber: row.vehicle_number || row.dl_number || row.pan_number || '—',
        docType: 'Driver & Vehicle KYC',
        panNumber: row.pan_number || '—',
        dlNumber: row.dl_number || '—',
        vehicleNumber: row.vehicle_number || '—',
        vehicleClass: row.vehicle_class || '—',
        priority: status === 'PENDING_REVIEW' ? 'Urgent' : 'Normal',
        submittedAt: row.updated_at || row.created_at,
        status,
        sections,
        docs: {
          profilePhoto: row.avatar_url || null,
          aadhaarFront: row.aadhaar_front_photo_url || null,
          dlFront: row.dl_front_photo_url || null,
          dlBack: row.dl_back_photo_url || null,
          rcDoc: row.rc_doc_url || null,
          insuranceDoc: row.insurance_doc_url || null,
          calibrationCert: row.calibration_cert_url || null,
        },
      };
    });
  }

  // API 3.2 - Approve / Reject Driver KYC Verification
  async decideVerification(
    itemId: string,
    dto: VerificationDecisionDto,
    adminId: string,
  ) {
    const targetStatus = dto.decision === 'APPROVED' ? 'VERIFIED' : 'REJECTED';
    const note = dto.reviewerNote ?? null;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      String(adminId || ''),
    );
    const reviewedByUuid = isUuid ? adminId : null;
    const required = ['personalKyc', 'vehicleKyc', 'hygieneReefer', 'bankPennyDrop', 'backgroundCheck'];

    const drvRes = await this.db.query(
      `SELECT id, user_id FROM public.drivers WHERE user_id::text = $1 OR id::text = $1 LIMIT 1`,
      [itemId],
    );
    if (!drvRes.rows.length) {
      throw new NotFoundException('Driver verification record not found');
    }
    const targetUserId = drvRes.rows[0].user_id;
    const targetDriverId = drvRes.rows[0].id;

    for (const section of required) {
      const upd = await this.db.query(
        `UPDATE public.driver_onboarding_reviews
         SET verification_status = $1,
             status = $1,
             overall_status = $1,
             can_go_online = $2,
             admin_remarks = $3,
             remarks = $3,
             reviewed_by = $4,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE user_id = $5 AND section = $6`,
        [targetStatus, dto.decision === 'APPROVED', note, reviewedByUuid, targetUserId, section],
      );
      if (upd.rowCount === 0) {
        await this.db.query(
          `INSERT INTO public.driver_onboarding_reviews (
             driver_id, driver_user_id, user_id, section, verification_status,
             status, overall_status, can_go_online, admin_remarks, remarks,
             reviewed_by, reviewed_at, created_at, updated_at
           ) VALUES ($1, $2, $2, $3, $4, $4, $4, $5, $6, $6, $7, NOW(), NOW(), NOW())`,
          [targetDriverId, targetUserId, section, targetStatus, dto.decision === 'APPROVED', note, reviewedByUuid],
        );
      }
    }

    await Promise.all([
      this.db.query(
        `UPDATE public.drivers SET kyc_status = $1, updated_at = NOW() WHERE user_id = $2`,
        [targetStatus, targetUserId],
      ).catch(() => {}),
      this.db.query(
        `UPDATE public.driver_profiles SET kyc_status = $1, updated_at = NOW() WHERE user_id = $2`,
        [targetStatus, targetUserId],
      ).catch(() => {}),
      this.db.query(
        `UPDATE public.vehicles SET kyc_status = $1, updated_at = NOW() WHERE owner_user_id = $2`,
        [targetStatus, targetUserId],
      ).catch(() => {}),
      dto.decision === 'APPROVED'
        ? this.db.query(
            `UPDATE public.users SET onboarding_step = 'VERIFIED', updated_at = NOW() WHERE id = $1`,
            [targetUserId],
          ).catch(() => {})
        : Promise.resolve(),
    ]);

    return {
      success: true,
      itemStatus: targetStatus,
    };
  }

  // API 3.3 - List Customers (Real customer_profiles + users)
  async getCustomers() {
    const result = await this.db.query(
      `SELECT
        cp.id,
        COALESCE(cp.display_name, u.full_name, cp.company_name, 'Customer') AS display_name,
        cp.company_name,
        COALESCE(cp.account_type, 'business') AS account_type,
        cp.gstin,
        COALESCE(cp.pan_number, cp.pan) AS pan,
        COALESCE(cp.fssai_license_number, cp.fssai_number) AS fssai,
        COALESCE(cp.billing_email, u.email) AS email,
        COALESCE(cp.billing_phone, u.mobile_number, u.phone) AS phone_number,
        cp.address_line1,
        cp.address_line2,
        cp.city,
        cp.state,
        cp.pincode,
        COALESCE(cp.status, CASE WHEN cp.is_gstin_verified THEN 'VERIFIED' ELSE 'ACTIVE' END) AS status,
        (SELECT COUNT(*)::int FROM public.bookings b WHERE b.customer_id = cp.id) AS total_bookings
       FROM public.customer_profiles cp
       LEFT JOIN public.users u ON u.id = cp.user_id
       ORDER BY cp.created_at DESC
       LIMIT 50`,
    );

    return result.rows.map((customer: any) => {
      const address = [
        customer.address_line1,
        customer.address_line2,
        customer.city,
        customer.state,
        customer.pincode,
      ]
        .filter(Boolean)
        .join(', ');

      return {
        customerId: customer.id,
        displayName: customer.display_name,
        companyName: customer.company_name || '—',
        legalName: customer.company_name || customer.display_name,
        accountType: String(customer.account_type || 'business').toUpperCase(),
        gstin: customer.gstin || '—',
        pan: customer.pan || '—',
        fssai: customer.fssai || '—',
        email: customer.email || '—',
        phone: customer.phone_number || '—',
        city: customer.city || '—',
        state: customer.state || '—',
        pincode: customer.pincode || '—',
        address: address || '—',
        totalBookings: Number(customer.total_bookings || 0),
        status: customer.status,
      };
    });
  }

  // API 3.4 - Create Enterprise Customer
  async createCustomer(dto: CreateCustomerDto) {
    const gstin = dto.gstin.toUpperCase();
    const pan = dto.pan.toUpperCase();

    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      throw new BadRequestException('Invalid GSTIN format');
    }

    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      throw new BadRequestException('Invalid PAN format');
    }

    try {
      const result = await this.db.query(
        `INSERT INTO admin_enterprise_customers (
          legal_name,
          gstin,
          pan,
          billing_email,
          credit_limit_inr,
          payment_terms,
          status
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE')
        RETURNING id, status, payment_terms`,
        [
          dto.legalBusinessName,
          gstin,
          pan,
          dto.billingEmail,
          dto.creditLimitInr,
          dto.paymentTerms,
        ],
      );

      return {
        customerId: result.rows[0].id,
        status: result.rows[0].status,
        message: `Customer created with ${result.rows[0].payment_terms} credit facility`,
      };
    } catch (error) {
      if (error.code === '23505') {
        throw new ConflictException(
          'A customer with this GSTIN already exists',
        );
      }
      throw error;
    }
  }

  // API 3.5 - List Transport Partners (Real drivers + vehicles + users)
  async getPartners() {
    const result = await this.db.query(
      `SELECT
        d.id,
        d.user_id,
        COALESCE(u.full_name, d.full_name, 'Driver') AS partner_name,
        COALESCE(u.mobile_number, u.phone, d.mobile_number) AS phone_number,
        COALESCE(d.partner_role, u.role::text, 'OWNER_CUM_DRIVER') AS partner_type,
        d.kyc_status,
        d.duty_status,
        d.trips_completed,
        d.average_rating,
        v.registration_number,
        COALESCE(v.vehicle_class_code_str, v.vehicle_class::text) AS vehicle_class,
        (
          SELECT COUNT(*)::int
          FROM public.trips t
          WHERE t.driver_user_id = d.user_id
            AND t.status NOT IN ('COMPLETED', 'CANCELLED', 'FAILED_DELIVERY')
        ) AS active_trips
       FROM public.drivers d
       LEFT JOIN public.users u ON u.id = d.user_id
       LEFT JOIN public.vehicles v ON v.id = d.assigned_vehicle_id
       ORDER BY d.created_at DESC
       LIMIT 50`,
    );

    return result.rows.map((partner: any) => ({
      partnerId: partner.id,
      partnerName: partner.partner_name,
      phone: partner.phone_number || '—',
      partnerType: partner.partner_type,
      vehicleNumber: partner.registration_number || 'Unassigned',
      vehicleClass: partner.vehicle_class || '—',
      dutyStatus: partner.duty_status || 'OFFLINE',
      completedTrips: Number(partner.trips_completed || 0),
      rating: Number(partner.average_rating || 5.0),
      bankAccountVerified: partner.kyc_status === 'VERIFIED',
      vehicleCount: partner.registration_number ? 1 : 0,
      activeTrips: Number(partner.active_trips || 0),
      complianceStatus: partner.kyc_status || 'PENDING',
    }));
  }

  // API 3.6 - Add Transport Partner
  async createPartner(dto: CreatePartnerDto) {
    const pan = dto.pan.toUpperCase();

    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      throw new BadRequestException('Invalid PAN format');
    }

    const result = await this.db.query(
      `INSERT INTO admin_transport_partners (
        partner_name,
        partner_type,
        pan,
        bank_upi_reference,
        vehicle_registration,
        reefer_make_model,
        compliance_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'PENDING_DOC_UPLOAD')
      RETURNING id, compliance_status`,
      [
        dto.partnerName,
        dto.partnerType,
        pan,
        dto.bankUpiReference ?? null,
        dto.vehicleRegistration ?? null,
        dto.reeferMakeModel ?? null,
      ],
    );

    return {
      partnerId: result.rows[0].id,
      status: result.rows[0].compliance_status,
    };
  }
}
