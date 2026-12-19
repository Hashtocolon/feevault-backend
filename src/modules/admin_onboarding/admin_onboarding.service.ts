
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

  // API 3.1 - Verification Queue
  async getVerificationQueue(
    queue?: string,
    priority?: string,
  ) {
    const allowedQueues = [
      'PARTNER_DOCS',
      'CUSTOMER_CREDIT',
      'PHARMA_LICENCE',
    ];

    const allowedPriorities = ['NORMAL', 'URGENT'];

    if (queue && !allowedQueues.includes(queue)) {
      throw new BadRequestException('Invalid queue filter');
    }

    if (priority && !allowedPriorities.includes(priority)) {
      throw new BadRequestException('Invalid priority filter');
    }

    const result = await this.db.query(
      `SELECT
        id,
        queue,
        applicant,
        reference_number,
        doc_type,
        priority,
        submitted_at,
        status
       FROM admin_verification_queue
       WHERE ($1::varchar IS NULL OR queue = $1)
         AND ($2::varchar IS NULL OR priority = $2)
       ORDER BY
         CASE WHEN priority = 'URGENT' THEN 0 ELSE 1 END,
         submitted_at ASC`,
      [queue ?? null, priority ?? null],
    );

    return result.rows.map((item) => ({
      id: item.id,
      queue: item.queue,
      applicant: item.applicant,
      referenceNumber: item.reference_number,
      docType: item.doc_type,
      priority:
        item.priority === 'URGENT' ? 'Urgent' : 'Normal',
      submittedAt: item.submitted_at,
      status: item.status,
    }));
  }

  // API 3.2 - Approve / Reject Verification
  async decideVerification(
    itemId: string,
    dto: VerificationDecisionDto,
    adminId: string,
  ) {
    const result = await this.db.query(
      `UPDATE admin_verification_queue
       SET
         status = $1,
         reviewer_note = $2,
         reviewed_by = $3,
         reviewed_at = NOW()
       WHERE id = $4
         AND status = 'PENDING_REVIEW'
       RETURNING id, status`,
      [
        dto.decision === 'APPROVED' ? 'ACTIVATED' : 'REJECTED',
        dto.reviewerNote ?? null,
        adminId,
        itemId,
      ],
    );

    if (!result.rows.length) {
      const existing = await this.db.query(
        `SELECT id, status
         FROM admin_verification_queue
         WHERE id = $1`,
        [itemId],
      );

      if (!existing.rows.length) {
        throw new NotFoundException('Verification item not found');
      }

      throw new ConflictException(
        `Verification item cannot be decided. Current status: ${existing.rows[0].status}`,
      );
    }

    return {
      success: true,
      itemStatus: result.rows[0].status,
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
