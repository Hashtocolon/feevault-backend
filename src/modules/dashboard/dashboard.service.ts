import {
  Injectable,
  BadRequestException,
  GoneException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import { DatabaseService } from '../../database/database.service';

import {
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'crypto';

import {
  mkdir,
  readFile,
  readdir,
  unlink,
  writeFile,
} from 'fs/promises';

import { tmpdir } from 'os';
import { join } from 'path';
@Injectable()
export class DashboardService {
  constructor(private readonly db: DatabaseService) { }

  async getDashboardSummary(userId: string) {
    if (!userId) {
      return {
        summary: {
          totalBookings: 0,
          activeBookings: 0,
          completedBookings: 0,
          cancelledBookings: 0,
        },
      };
    }

    const res = await this.db.query(
      `SELECT
         COUNT(*) FILTER (
           WHERE LOWER(b.status::text) IN ('delivered','completed')
         )::int AS total_bookings,
         COUNT(*) FILTER (
           WHERE LOWER(b.status::text) IN (
             'confirmed','driver_assigned','in_transit','en_route',
             'assigned','at_pickup','loading','unloading','pre_cooling','at_checkpoint','at_delivery'
           )
           AND b.assigned_driver_id IS NOT NULL
         )::int AS active_bookings,
         COUNT(*) FILTER (
           WHERE LOWER(b.status::text) IN ('delivered','completed')
         )::int AS completed_bookings,
         COUNT(*) FILTER (
           WHERE LOWER(b.status::text) IN ('cancelled','canceled')
         )::int AS cancelled_bookings
       FROM bookings b
       WHERE b.user_id = $1::uuid
          OR b.customer_id IN (
            SELECT id FROM customer_profiles WHERE user_id = $1::uuid
          )`,
      [userId],
    );

    const row = res.rows[0] || {};

    // SLA compliance = % of tracked trips (in transit or delivered) with NO temperature excursion.
    // Returns null when there are no tracked trips yet, so the app can show "—" instead of a fake number.
    let slaCompliancePercent: number | null = null;
    let slaBreachesToday = 0;
    try {
      const sla = await this.db.query(
        `WITH my AS (
           SELECT b.id, b.booking_ref
           FROM bookings b
           WHERE (b.user_id = $1::uuid
              OR b.customer_id IN (SELECT id FROM customer_profiles WHERE user_id = $1::uuid))
             AND LOWER(b.status::text) IN ('in_transit','en_route','delivered','completed')
         ),
         flagged AS (
           SELECT m.id,
                  EXISTS (
                    SELECT 1 FROM trip_iot_excursion_logs l
                    WHERE l.booking_ref = m.booking_ref
                       OR l.trip_id::text IN (SELECT t.id::text FROM trips t WHERE t.booking_id = m.id)
                  ) AS has_excursion
           FROM my m
         )
         SELECT COUNT(*)::int AS tracked,
                COUNT(*) FILTER (WHERE has_excursion)::int AS breached
         FROM flagged`,
        [userId],
      );
      const tracked = sla.rows[0]?.tracked || 0;
      const breached = sla.rows[0]?.breached || 0;
      if (tracked > 0) {
        slaCompliancePercent = Math.round(((tracked - breached) / tracked) * 1000) / 10;
      }
      slaBreachesToday = breached;
    } catch {
      slaCompliancePercent = null;
    }

    return {
      summary: {
        totalBookings: row.total_bookings || 0,
        activeBookings: row.active_bookings || 0,
        completedBookings: row.completed_bookings || 0,
        cancelledBookings: row.cancelled_bookings || 0,
        slaCompliancePercent,
        slaBreaches: slaBreachesToday,
      },
    };
  }

  async getActiveShipments(userId: string) {
    if (!userId) {
      return { totalActiveCount: 0, shipments: [] };
    }

    const result = await this.db.query(
      `SELECT
         b.id,
         b.booking_ref,
         b.status::text AS status,
         b.origin_city,
         b.origin_address,
         b.origin_lat,
         b.origin_lng,
         b.destination_city,
         b.destination_address,
         b.destination_lat,
         b.destination_lng,
         b.total_distance_km,
         b.pickup_window_start,
         b.scheduled_delivery_eta,
         b.vehicle_class::text AS vehicle_class,
         b.temp_band::text AS temp_band,
         b.sla_min_temp_c,
         b.sla_max_temp_c,
         b.target_setpoint_c,
         b.digital_seal_number,
         b.is_seal_locked,
         b.created_at,
         d.full_name AS driver_name,
         d.mobile_number AS driver_phone,
         d.hygiene_grade::text AS driver_hygiene_grade,
         v.registration_number AS vehicle_number,
         ts.chamber_temp_c AS live_temp_c,
         ts.latitude AS live_lat,
         ts.longitude AS live_lng,
         ts.recorded_at AS live_temp_at
       FROM bookings b
       LEFT JOIN drivers d ON d.id = b.assigned_driver_id
       LEFT JOIN vehicles v ON v.id = b.assigned_vehicle_id
       LEFT JOIN LATERAL (
         SELECT chamber_temp_c, latitude, longitude, recorded_at
         FROM telematics_snapshots
         WHERE booking_id = b.id
         ORDER BY recorded_at DESC
         LIMIT 1
       ) ts ON TRUE
       WHERE (
         b.user_id = $1::uuid
         OR b.customer_id IN (
           SELECT id FROM customer_profiles WHERE user_id = $1::uuid
         )
       )
       AND LOWER(b.status::text) IN (
         'confirmed','driver_assigned','in_transit','en_route',
         'searching','assigned','at_pickup','loading','unloading'
       )
       ORDER BY b.created_at DESC`,
      [userId],
    );

    const maskPhone = (p?: string | null) => {
      if (!p) return null;
      const d = p.replace(/\D/g, '').slice(-10);
      if (d.length < 10) return p;
      return `+91 ${d.slice(0, 2)}XXX XX${d.slice(-3)}`;
    };

    const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const R = 6371;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
          Math.cos(toRad(lat2)) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    return {
      totalActiveCount: result.rows.length,
      shipments: result.rows.map((row) => {
        const pickupObj = {
          city: row.origin_city || null,
          line1: row.origin_address || null,
        };
        const dropObj = {
          city: row.destination_city || null,
          line1: row.destination_address || null,
        };
        const totalDistKm =
          row.total_distance_km != null
            ? Number(row.total_distance_km)
            : row.origin_lat != null &&
                row.origin_lng != null &&
                row.destination_lat != null &&
                row.destination_lng != null
              ? Math.round(
                  haversineKm(
                    Number(row.origin_lat),
                    Number(row.origin_lng),
                    Number(row.destination_lat),
                    Number(row.destination_lng),
                  ) * 1.32,
                )
              : null;
        const distanceRemainingKm =
          row.live_lat != null &&
          row.live_lng != null &&
          row.destination_lat != null &&
          row.destination_lng != null
            ? Math.max(
                0,
                Math.round(
                  haversineKm(
                    Number(row.live_lat),
                    Number(row.live_lng),
                    Number(row.destination_lat),
                    Number(row.destination_lng),
                  ) * 1.32,
                ),
              )
            : totalDistKm;
        const liveTemp =
          row.live_temp_c != null
            ? Number(row.live_temp_c)
            : row.target_setpoint_c != null
              ? Number(row.target_setpoint_c)
              : null;
        const minT = row.sla_min_temp_c != null ? Number(row.sla_min_temp_c) : null;
        const maxT = row.sla_max_temp_c != null ? Number(row.sla_max_temp_c) : null;
        const tempStatus =
          liveTemp !== null && minT !== null && maxT !== null
            ? liveTemp >= minT && liveTemp <= maxT
              ? 'safe'
              : 'excursion'
            : 'safe';
        const freshnessSec = row.live_temp_at
          ? Math.max(0, Math.round((Date.now() - new Date(row.live_temp_at).getTime()) / 1000))
          : 0;
        const gradeRaw = row.driver_hygiene_grade
          ? String(row.driver_hygiene_grade).replace(/^grade_/i, '').toUpperCase()
          : null;

        return {
          id: row.id,
          bookingRef: row.booking_ref,
          booking_ref: row.booking_ref,
          status: row.status,
          originCity: row.origin_city,
          originAddress: row.origin_address || row.origin_city || null,
          destinationCity: row.destination_city,
          destinationAddress: row.destination_address || row.destination_city || null,
          totalDistanceKm: totalDistKm,
          distanceRemainingKm,
          pickupAddress: pickupObj,
          pickup_address: pickupObj,
          dropAddress: dropObj,
          drop_address: dropObj,
          scheduledPickupAt: row.pickup_window_start,
          scheduled_pickup_at: row.pickup_window_start,
          scheduledDeliveryEta: row.scheduled_delivery_eta,
          vehicleClass: row.vehicle_class,
          vehicle_class: row.vehicle_class,
          tempBand: row.temp_band,
          targetSetpointC: row.target_setpoint_c != null ? Number(row.target_setpoint_c) : null,
          currentTempC: liveTemp,
          tempStatus,
          digitalSealNumber: row.digital_seal_number,
          isSealLocked: Boolean(row.is_seal_locked),
          telematics: {
            dataFreshnessSeconds: freshnessSec,
            isDualSyncActive: Boolean(row.live_temp_at),
            digitalSealNumber: row.digital_seal_number || null,
            isSealLocked: Boolean(row.is_seal_locked),
          },
          driver: {
            name: row.driver_name || null,
            vehicleNumber: row.vehicle_number || null,
            vehicleClass: row.vehicle_class || null,
            phoneMasked: maskPhone(row.driver_phone),
            hygieneGrade: gradeRaw,
          },
          createdAt: row.created_at,
        };
      }),
    };
  }

  // SCREEN 13 - API 1: Fetch Filtered Shipments
  async getShipments(
    userId: string,
    filters: {
      status: string;
      search: string;
      dateRange: string;
      page: string;
      limit: string;
    },
  ) {
    if (!userId) {
      throw new BadRequestException('User authentication is required.');
    }

    const status = String(filters.status || 'all').toLowerCase();
    const search = String(filters.search || '').trim();
    const dateRange = String(filters.dateRange || '30d').toLowerCase();
    const page = Number(filters.page || 1);
    const limit = Number(filters.limit || 20);

    const allowedStatuses = [
      'all',
      'in_transit',
      'scheduled',
      'delivered',
      'disputed',
      'cancelled',
    ];

    if (!allowedStatuses.includes(status)) {
      throw new BadRequestException('Invalid shipment status filter.');
    }

    if (!['30d', '90d', 'all'].includes(dateRange)) {
      throw new BadRequestException('Invalid dateRange.');
    }

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    ) {
      throw new BadRequestException('Invalid pagination values.');
    }

    const ownedCte = `
      WITH owned_bookings AS (
        SELECT
          b.*,
          CASE
            WHEN LOWER(b.status::text) = 'disputed'
              OR EXISTS (
                SELECT 1
                FROM claims c
                WHERE c.booking_id = b.id
              )
              THEN 'disputed'

            WHEN LOWER(b.status::text) IN
              ('at_pickup', 'loading', 'in_transit', 'en_route', 'at_checkpoint', 'at_delivery', 'failed_delivery')
              THEN 'in_transit'

            WHEN LOWER(b.status::text) IN
              ('delivered', 'completed')
              THEN 'delivered'

            WHEN LOWER(b.status::text) IN
              ('cancelled', 'canceled')
              THEN 'cancelled'

            ELSE 'scheduled'
          END AS shipment_status

        FROM bookings b
        WHERE LOWER(b.status::text) <> 'draft'
          AND (
            b.user_id::text = $1
          OR EXISTS (
            SELECT 1
            FROM customer_profiles cp
            WHERE cp.id = b.customer_id
              AND cp.user_id::text = $1
          )
        )
      )
    `;

    // Get counts for all shipment status tabs.
    const countsResult = await this.db.query(
      `${ownedCte}
       SELECT
         COUNT(*) AS all_count,
         COUNT(*) FILTER (
           WHERE shipment_status = 'in_transit'
         ) AS in_transit,
         COUNT(*) FILTER (
           WHERE shipment_status = 'scheduled'
         ) AS scheduled,
         COUNT(*) FILTER (
           WHERE shipment_status = 'delivered'
         ) AS delivered,
         COUNT(*) FILTER (
           WHERE shipment_status = 'disputed'
         ) AS disputed,
         COUNT(*) FILTER (
           WHERE shipment_status = 'cancelled'
         ) AS cancelled
       FROM owned_bookings`,
      [userId],
    );

    // Fetch only the requested page.
    const offset = (page - 1) * limit;

    const listResult = await this.db.query(
      `${ownedCte},
       filtered_shipments AS (
         SELECT *
         FROM owned_bookings f
         WHERE
           ($2 = 'all' OR f.shipment_status = $2)

           AND (
             $3 = ''
             OR CONCAT_WS(
               ' ',
               f.booking_ref,
               f.lr_number,
               f.origin_city,
               f.destination_city,
               f.origin_address,
               f.destination_address
             ) ILIKE '%' || $3 || '%'
           )

           AND (
             $4 = 'all'
             OR COALESCE(
               f.pickup_date::timestamptz,
               f.created_at
             ) >= NOW() -
               CASE
                 WHEN $4 = '30d' THEN INTERVAL '30 days'
                 ELSE INTERVAL '90 days'
               END
           )
       )

       SELECT
         f.id,
         f.booking_ref,
         f.lr_number,
         f.origin_city,
         f.origin_address,
         f.destination_city,
         f.destination_address,
         COALESCE(
           f.pickup_date::text,
           f.pickup_window_start::text,
           f.created_at::text
         ) AS pickup_date,

         f.shipment_status,
         f.temp_band::text AS temp_band,
         f.total_distance_km,
         f.sla_min_temp_c,
         f.sla_max_temp_c,
         f.target_setpoint_c,
         f.digital_seal_number,
         f.is_seal_locked,
         d.full_name AS driver_name,
         d.hygiene_grade::text AS driver_hygiene_grade,
         v.registration_number AS vehicle_number,
         COALESCE(vc.class_name, f.vehicle_class::text) AS vehicle_class_name,
         ts.recorded_at AS live_temp_at,

         COALESCE(
           q.cargo_description,
           (
             SELECT cl.description
             FROM cargo_lines cl
             WHERE cl.booking_id = f.id
             LIMIT 1
           )
         ) AS cargo_description,
         COALESCE(
           t.precooling_status,
           ''
         ) AS precooling_status,

         COALESCE(
           ts.chamber_temp_c,
           temperature.manual_temp_c,
           t.precooling_chamber_temp_c,
           f.target_setpoint_c
         ) AS current_temp_c,

         latest_claim.id AS claim_id,
         latest_claim.status AS claim_status,
         latest_claim.claim_value_minor,
         latest_claim.is_within_24hr_window,

         latest_rating.rating_stars,
         latest_rating.hygiene_grade_observed,
         latest_rating.tags AS rating_tags,
         latest_rating.feedback AS rating_feedback,
         latest_rating.created_at AS rated_at

       FROM filtered_shipments f

       LEFT JOIN LATERAL (
         SELECT
           bq.cargo_description
         FROM booking_quotes bq
         WHERE
           bq.converted_booking_id = f.id
           OR (
             f.quote_id IS NOT NULL
             AND bq.quote_id = f.quote_id
           )
         ORDER BY
           (bq.converted_booking_id = f.id) DESC NULLS LAST
         LIMIT 1
       ) q ON TRUE

       LEFT JOIN LATERAL (
         SELECT
           t.id,
           t.precooling_status,
           t.precooling_chamber_temp_c
         FROM trips t
         WHERE t.booking_id = f.id
         ORDER BY t.created_at DESC
         LIMIT 1
       ) t ON TRUE

       LEFT JOIN drivers d ON d.id = f.assigned_driver_id
       LEFT JOIN vehicles v ON v.id = f.assigned_vehicle_id
       LEFT JOIN admin_vehicle_classes vc ON vc.id = v.vehicle_class

       LEFT JOIN LATERAL (
         SELECT chamber_temp_c, recorded_at
         FROM telematics_snapshots
         WHERE booking_id = f.id
         ORDER BY recorded_at DESC
         LIMIT 1
       ) ts ON TRUE

       LEFT JOIN LATERAL (
         SELECT
           tm.manual_temp_c
         FROM trip_manual_temp_logs tm
         WHERE tm.trip_id = t.id
         ORDER BY tm.reading_timestamp DESC
         LIMIT 1
       ) temperature ON TRUE

       LEFT JOIN LATERAL (
         SELECT
           c.id,
           c.status,
           c.claim_value_minor,
           c.is_within_24hr_window
         FROM claims c
         WHERE c.booking_id = f.id
         ORDER BY c.filed_at DESC
         LIMIT 1
       ) latest_claim ON TRUE

       LEFT JOIN LATERAL (
         SELECT
           tr.rating_stars,
           tr.hygiene_grade_observed,
           tr.tags,
           tr.feedback,
           tr.created_at
         FROM trip_ratings tr
         WHERE tr.booking_id = f.id
         ORDER BY tr.created_at DESC
         LIMIT 1
       ) latest_rating ON TRUE

       ORDER BY f.created_at DESC

       LIMIT $5 OFFSET $6`,
      [userId, status, search, dateRange, limit, offset],
    );

    const countRow = countsResult.rows[0];

    const filteredCountResult = await this.db.query(
      `${ownedCte}
       SELECT COUNT(*) AS total
       FROM owned_bookings f
       WHERE ($2 = 'all' OR f.shipment_status = $2)
         AND (
           $3 = ''
           OR CONCAT_WS(
             ' ',
             f.booking_ref,
             f.lr_number,
             f.origin_city,
             f.destination_city,
             f.origin_address,
             f.destination_address
           ) ILIKE '%' || $3 || '%'
         )
         AND (
           $4 = 'all'
           OR COALESCE(
             f.pickup_date::timestamptz,
             f.created_at
           ) >= NOW() -
             CASE
               WHEN $4 = '30d' THEN INTERVAL '30 days'
               ELSE INTERVAL '90 days'
             END
         )`,
      [userId, status, search, dateRange],
    );

    const totalRecords = Number(
      filteredCountResult.rows[0]?.total || 0,
    );

    const formatAmount = (minor: any) =>
      new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
      }).format(Number(minor || 0) / 100);

    const shipments = listResult.rows.map((row: any) => {
      const temp =
        row.current_temp_c == null
          ? null
          : Number(row.current_temp_c);

      const minTemp =
        row.sla_min_temp_c == null
          ? null
          : Number(row.sla_min_temp_c);

      const maxTemp =
        row.sla_max_temp_c == null
          ? null
          : Number(row.sla_max_temp_c);

      const temperatureStatus =
        temp === null || minTemp === null || maxTemp === null
          ? null
          : temp >= minTemp && temp <= maxTemp
            ? 'safe'
            : 'excursion_reported';

      const claim = row.claim_id
        ? {
          claimId: row.claim_id,
          status: row.claim_status,
          amountMinor: Number(row.claim_value_minor),
          amountFormatted: formatAmount(
            row.claim_value_minor,
          ),
          isWithin24HrWindow:
            row.is_within_24hr_window,
        }
        : null;

      const targetTemp =
        row.target_setpoint_c == null
          ? null
          : Number(row.target_setpoint_c);

      const minLabel =
        minTemp == null ? null : `${minTemp}°C`;

      const maxLabel =
        maxTemp == null ? null : `${maxTemp}°C`;

      const bandPrefix = row.temp_band
        ? String(row.temp_band).replace(/_/g, ' ').toUpperCase()
        : null;

      const tempBandLabel = bandPrefix
        ? targetTemp != null
          ? `${bandPrefix} · ${targetTemp > 0 ? `+${targetTemp}` : targetTemp}°C`
          : minLabel && maxLabel
            ? `${bandPrefix} · ${minLabel} to ${maxLabel}`
            : bandPrefix
        : targetTemp != null
          ? `Target: ${targetTemp}°C`
          : minLabel && maxLabel
            ? `Target range: ${minLabel} to ${maxLabel}`
            : null;

      const isPreCoolingActive = [
        'in_progress',
        'active',
        'running',
      ].includes(
        String(row.precooling_status).toLowerCase(),
      );

      const actions =
        row.shipment_status === 'disputed'
          ? ['view_claim']
          : row.shipment_status === 'in_transit'
            ? ['track_live']
            : ['details'];

      const freshnessSec = row.live_temp_at
        ? Math.max(0, Math.round((Date.now() - new Date(row.live_temp_at).getTime()) / 1000))
        : 0;
      const gradeRaw = row.driver_hygiene_grade
        ? String(row.driver_hygiene_grade).replace(/^grade_/i, '').toUpperCase()
        : null;

      return {
        shipmentId: row.id,
        bookingRef: row.booking_ref,
        lrNumber: row.lr_number,
        origin:
          row.origin_city || row.origin_address,
        originAddress: row.origin_address || null,
        destination:
          row.destination_city || row.destination_address,
        destinationAddress: row.destination_address || null,
        pickupDate: row.pickup_date,
        totalDistanceKm: row.total_distance_km != null ? Number(row.total_distance_km) : null,
        cargoDescription: row.cargo_description,
        tempBand: row.temp_band || null,
        tempBandLabel,
        currentTempC: temp,
        tempStatus: temperatureStatus,
        status: row.shipment_status,
        rawStatus: row.raw_status || row.shipment_status,
        fareTotal: row.fare_total_minor != null ? (Number(row.fare_total_minor) / 100).toFixed(2) : '',
        paymentStatus: row.payment_status ?? '',
        refundStatus: row.refund_status ?? '',
        isPreCoolingActive,
        telematics: {
          dataFreshnessSeconds: freshnessSec,
          isDualSyncActive: Boolean(row.live_temp_at),
          digitalSealNumber: row.digital_seal_number || null,
          isSealLocked: Boolean(row.is_seal_locked),
        },
        driver: row.driver_name
          ? {
              name: row.driver_name,
              vehicleNumber: row.vehicle_number || null,
              vehicleClass: row.vehicle_class_name || null,
              hygieneGrade: gradeRaw,
            }
          : null,
        userRating:
          row.rating_stars != null
            ? {
                ratingStars: Number(row.rating_stars),
                hygieneGradeObserved: row.hygiene_grade_observed || null,
                tags: Array.isArray(row.rating_tags) ? row.rating_tags : [],
                feedback: row.rating_feedback || null,
                ratedAt: row.rated_at || null,
              }
            : null,
        claim,
        actions,
      };
    });

    return {
      countsByStatus: {
        all: Number(countRow.all_count),
        in_transit: Number(countRow.in_transit),
        scheduled: Number(countRow.scheduled),
        delivered: Number(countRow.delivered),
        disputed: Number(countRow.disputed),
        cancelled: Number(countRow.cancelled),
      },
      pagination: {
        page,
        limit,
        totalRecords,
        totalPages: Math.ceil(totalRecords / limit),
      },
      shipments,
    };
  }
  private getShipmentExportSecret(): string {
    const secret = process.env.SHIPMENT_EXPORT_SECRET;

    if (!secret || secret.length < 32) {
      throw new InternalServerErrorException(
        'SHIPMENT_EXPORT_SECRET is not configured correctly.',
      );
    }

    return secret;
  }

  async exportShipments(
    userId: string,
    filters: {
      status: string;
      dateRange: string;
    },
  ) {
    if (!userId) {
      throw new BadRequestException('User authentication is required.');
    }

    // Reuse the existing filtered shipments API in pages of 100.
    const shipments: any[] = [];
    let page = 1;
    let totalPages = 1;

    do {
      const result = await this.getShipments(userId, {
        status: filters.status || 'all',
        search: '',
        dateRange: filters.dateRange || 'all',
        page: String(page),
        limit: '50',
      });

      shipments.push(...result.shipments);
      totalPages = result.pagination.totalPages;
      page++;
    } while (page <= totalPages);

    const headers = [
      'Shipment ID',
      'Booking Reference',
      'LR Number',
      'Origin',
      'Destination',
      'Pickup Date',
      'Cargo Description',
      'Temperature Band',
      'Current Temperature (C)',
      'Temperature Status',
      'Shipment Status',
      'Pre-cooling Active',
      'Claim ID',
      'Claim Status',
      'Claim Amount Minor',
      'Claim Amount Formatted',
      'Within 24 Hour Window',
      'Fare Total',
      'Payment Status',
      'Refund Status',
    ];

    const csvCell = (value: any): string => {
      const text = value == null ? '' : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };

    const csvRows = shipments.map((shipment) => [
      shipment.shipmentId,
      shipment.bookingRef,
      shipment.lrNumber,
      shipment.origin,
      shipment.destination,
      shipment.pickupDate,
      shipment.cargoDescription,
      shipment.tempBandLabel,
      shipment.currentTempC,
      shipment.tempStatus,
      shipment.status,
      shipment.isPreCoolingActive,
      shipment.claim?.claimId,
      shipment.claim?.status,
      shipment.claim?.amountMinor,
      shipment.claim?.amountFormatted,
      shipment.claim?.isWithin24HrWindow,
      shipment.fareTotal,
      shipment.paymentStatus,
      shipment.refundStatus,
    ]);

    const csvContent =
      '\uFEFF' +
      [
        headers.map(csvCell).join(','),
        ...csvRows.map((row) => row.map(csvCell).join(',')),
      ].join('\r\n');

    const generatedAt = new Date();
    const expiresAt = Math.floor(generatedAt.getTime() / 1000) + 1800;
    const fileId = randomUUID();

    const timestamp = generatedAt
      .toISOString()
      .replace(/\D/g, '')
      .slice(0, 14);

    const fileName = `Zoopp_Shipments_Export_${timestamp}.csv`;

    const exportDirectory = join(
      tmpdir(),
      'zoopp-shipments-exports',
    );

    await mkdir(exportDirectory, { recursive: true });

    // Remove expired export files when a new export is generated.
    const existingFiles = await readdir(exportDirectory);

    for (const existingFile of existingFiles) {
      const match = /^([0-9a-f-]{36})\.(\d+)\.csv$/i.exec(
        existingFile,
      );

      if (match && Number(match[2]) <= Math.floor(Date.now() / 1000)) {
        await unlink(join(exportDirectory, existingFile)).catch(() => { });
      }
    }

    const filePath = join(
      exportDirectory,
      `${fileId}.${expiresAt}.csv`,
    );

    await writeFile(filePath, csvContent, {
      encoding: 'utf8',
      flag: 'wx',
    });

    // Sign the download token using the private environment secret.
    const payload = `${fileId}.${expiresAt}.${fileName}`;

    const signature = createHmac(
      'sha256',
      this.getShipmentExportSecret(),
    )
      .update(payload)
      .digest('base64url');

    const token = Buffer.from(
      `${payload}.${signature}`,
    ).toString('base64url');

    return {
      token,
      fileName,
      generatedAt: generatedAt.toISOString(),
      expiresInSeconds: 1800,
    };
  }

  async getShipmentExport(token: string) {
    const secret = this.getShipmentExportSecret();

    let decoded: string;

    try {
      decoded = Buffer.from(token, 'base64url').toString('utf8');
    } catch {
      throw new NotFoundException('Invalid export download link.');
    }

    const lastDot = decoded.lastIndexOf('.');
    if (lastDot === -1) {
      throw new NotFoundException('Invalid export download link.');
    }
    const signature = decoded.slice(lastDot + 1);
    const payload = decoded.slice(0, lastDot);
    const firstDot = payload.indexOf('.');
    const secondDot = payload.indexOf('.', firstDot + 1);
    if (firstDot === -1 || secondDot === -1) {
      throw new NotFoundException('Invalid export download link.');
    }
    const fileId = payload.slice(0, firstDot);
    const expiresText = payload.slice(firstDot + 1, secondDot);
    const fileName = payload.slice(secondDot + 1);

    if (
      !/^[0-9a-f-]{36}$/i.test(fileId) ||
      !/^\d+$/.test(expiresText) ||
      !/^[A-Za-z0-9_-]+\.csv$/.test(fileName)
    ) {
      throw new NotFoundException('Invalid export download link.');
    }

    const expectedSignature = createHmac('sha256', secret)
      .update(payload)
      .digest('base64url');

    const expectedBuffer = Buffer.from(expectedSignature, 'base64url');
    const actualBuffer = Buffer.from(signature, 'base64url');

    if (
      actualBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(actualBuffer, expectedBuffer)
    ) {
      throw new NotFoundException('Invalid export download link.');
    }

    const expiresAt = Number(expiresText);

    if (expiresAt <= Math.floor(Date.now() / 1000)) {
      const expiredPath = join(
        tmpdir(),
        'zoopp-shipments-exports',
        `${fileId}.${expiresAt}.csv`,
      );

      await unlink(expiredPath).catch(() => { });

      throw new GoneException('This export download link has expired.');
    }

    const filePath = join(
      tmpdir(),
      'zoopp-shipments-exports',
      `${fileId}.${expiresAt}.csv`,
    );

    try {
      const content = await readFile(filePath, 'utf8');

      return {
        fileName,
        content,
      };
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        throw new GoneException('The exported CSV file is no longer available.');
      }

      throw error;
    }
  }

  async getCustomerNotifications(userId: string) {
    if (!userId) {
      return { unreadCount: 0, notifications: [] };
    }

    const [bookingsRes, excursionsRes, claimsRes, misRes] = await Promise.all([
      this.db.query(
        `SELECT
           b.id,
           b.booking_ref,
           b.status::text AS status,
           b.payment_status::text AS payment_status,
           b.refund_status,
           b.refund_amount_minor,
           b.fare_total_minor,
           b.origin_city,
           b.destination_city,
           b.origin_address,
           b.destination_address,
           b.is_precooling_passed,
           b.precooling_verified_at,
           b.assigned_driver_id,
           b.created_at,
           b.updated_at,
           d.full_name AS driver_name,
           v.registration_number AS vehicle_number,
           cov.is_verified AS otp_verified,
           cov.verified_at AS otp_verified_at
         FROM bookings b
         LEFT JOIN drivers d ON d.id = b.assigned_driver_id
         LEFT JOIN vehicles v ON v.id = b.assigned_vehicle_id
         LEFT JOIN consignee_otp_verifications cov ON cov.booking_id = b.id
         WHERE (
           b.user_id = $1::uuid
           OR b.customer_id IN (SELECT id FROM customer_profiles WHERE user_id = $1::uuid)
         )
         ORDER BY b.created_at DESC
         LIMIT 25`,
        [userId],
      ),
      this.db.query(
        `SELECT
           ts.id,
           ts.booking_id,
           ts.chamber_temp_c,
           ts.recorded_at,
           b.booking_ref,
           b.sla_min_temp_c,
           b.sla_max_temp_c
         FROM telematics_snapshots ts
         JOIN bookings b ON b.id = ts.booking_id
         WHERE (
           b.user_id = $1::uuid
           OR b.customer_id IN (SELECT id FROM customer_profiles WHERE user_id = $1::uuid)
         )
         AND b.sla_min_temp_c IS NOT NULL
         AND b.sla_max_temp_c IS NOT NULL
         AND (ts.chamber_temp_c < b.sla_min_temp_c OR ts.chamber_temp_c > b.sla_max_temp_c)
         ORDER BY ts.recorded_at DESC
         LIMIT 10`,
        [userId],
      ),
      this.db.query(
        `SELECT
           c.id,
           c.claim_ref,
           c.status::text AS status,
           c.claim_type::text AS claim_type,
           c.created_at,
           c.updated_at,
           b.id AS booking_id,
           b.booking_ref
         FROM claims c
         LEFT JOIN bookings b ON b.id = c.booking_id
         WHERE c.customer_id IN (SELECT id FROM customer_profiles WHERE user_id = $1::uuid)
         ORDER BY c.created_at DESC
         LIMIT 10`,
        [userId],
      ),
      this.db.query(
        `SELECT
           m.id,
           m.contract_id,
           m.billing_month,
           m.total_bill_amount,
           m.client_status,
           m.paid_at,
           m.approved_at,
           m.created_at,
           v.registration_number AS vehicle_number
         FROM monthly_mis_invoices m
         JOIN dedicated_contracts dc ON dc.id = m.contract_id
         LEFT JOIN vehicles v ON v.id = dc.assigned_vehicle_id
         WHERE dc.customer_id IN (SELECT id FROM customer_profiles WHERE user_id = $1::uuid)
         ORDER BY m.created_at DESC
         LIMIT 10`,
        [userId],
      ),
    ]);

    const items: any[] = [];

    for (const b of bookingsRes.rows) {
      const routeLabel = `${b.origin_address || b.origin_city || 'Origin'} → ${b.destination_address || b.destination_city || 'Destination'}`;
      const payStatus = String(b.payment_status || '').toLowerCase();
      const bStatus = String(b.status || '').toLowerCase();
      const fareInr =
        b.fare_total_minor != null && Number(b.fare_total_minor) > 0
          ? `₹${(Number(b.fare_total_minor) / 100).toLocaleString('en-IN')}`
          : null;

      if (payStatus === 'paid' || payStatus === 'captured' || !['draft', 'cancelled'].includes(bStatus)) {
        items.push({
          id: `pay-${b.id}`,
          type: 'payment',
          category: 'payments',
          title: payStatus === 'paid' || payStatus === 'captured' ? 'Payment Successful' : 'Booking Confirmed',
          message: fareInr
            ? `Payment of ${fareInr} confirmed for ${b.booking_ref} (${routeLabel}).`
            : `Booking ${b.booking_ref} confirmed for ${routeLabel}.`,
          bookingId: b.id,
          bookingRef: b.booking_ref,
          createdAt: b.created_at,
        });
      }

      if (b.refund_status === 'refunded' || payStatus === 'refunded') {
        const refInr = b.refund_amount_minor
          ? `₹${(Number(b.refund_amount_minor) / 100).toLocaleString('en-IN')}`
          : fareInr || 'full amount';
        items.push({
          id: `rfd-${b.id}`,
          type: 'payment',
          category: 'payments',
          title: 'Refund Approved & Processed',
          message: `Refund of ${refInr} for ${b.booking_ref} (${routeLabel}) has been approved by Zoopp Admin and sent to your account.`,
          bookingId: b.id,
          bookingRef: b.booking_ref,
          createdAt: b.updated_at || b.created_at,
        });
      } else if (b.refund_status === 'pending_approval') {
        const refInr = b.refund_amount_minor
          ? `₹${(Number(b.refund_amount_minor) / 100).toLocaleString('en-IN')}`
          : fareInr || 'full amount';
        items.push({
          id: `rfd-pend-${b.id}`,
          type: 'payment',
          category: 'payments',
          title: 'Cancellation Refund Pending',
          message: `Booking ${b.booking_ref} cancelled (${routeLabel}). Refund of ${refInr} is awaiting Admin approval.`,
          bookingId: b.id,
          bookingRef: b.booking_ref,
          createdAt: b.updated_at || b.created_at,
        });
      }

      if (b.assigned_driver_id && b.driver_name) {
        items.push({
          id: `drv-${b.id}`,
          type: 'dispatch',
          category: 'trips',
          title: 'Driver & Reefer Assigned',
          message: `${b.driver_name}${b.vehicle_number ? ` (${b.vehicle_number})` : ''} assigned to ${b.booking_ref}.`,
          bookingId: b.id,
          bookingRef: b.booking_ref,
          createdAt: b.precooling_verified_at || b.updated_at || b.created_at,
        });
      }

      if (b.is_precooling_passed || ['in_transit', 'en_route', 'at_delivery'].includes(bStatus)) {
        items.push({
          id: `trn-${b.id}`,
          type: 'transit',
          category: 'trips',
          title: 'Pre-Cooling Passed & In Transit',
          message: `${b.booking_ref} cleared pre-cooling and is moving toward ${b.destination_city || 'delivery dock'}.`,
          bookingId: b.id,
          bookingRef: b.booking_ref,
          createdAt: b.precooling_verified_at || b.updated_at || b.created_at,
        });
      }

      if (['delivered', 'completed'].includes(bStatus) || b.otp_verified) {
        items.push({
          id: `del-${b.id}`,
          type: 'delivered',
          category: 'trips',
          title: 'Delivery Completed',
          message: `${b.booking_ref} delivered at ${b.destination_city || 'destination'}${b.otp_verified ? ' (Consignee OTP Verified)' : ''}.`,
          bookingId: b.id,
          bookingRef: b.booking_ref,
          createdAt: b.otp_verified_at || b.updated_at || b.created_at,
        });
      }
    }

    for (const ex of excursionsRes.rows) {
      items.push({
        id: `exc-${ex.id}`,
        type: 'excursion',
        category: 'alerts',
        title: 'Temperature Excursion Alert',
        message: `Chamber temp hit ${Number(ex.chamber_temp_c).toFixed(1)}°C (SLA ${Number(ex.sla_min_temp_c)}°C to ${Number(ex.sla_max_temp_c)}°C) on ${ex.booking_ref}.`,
        bookingId: ex.booking_id,
        bookingRef: ex.booking_ref,
        createdAt: ex.recorded_at,
      });
    }

    for (const cl of claimsRes.rows) {
      const st = String(cl.status || 'submitted').replace(/_/g, ' ').toUpperCase();
      items.push({
        id: `clm-${cl.id}`,
        type: 'claim',
        category: 'alerts',
        title: `Claim ${st}`,
        message: `Claim ${cl.claim_ref || ''} for ${cl.booking_ref || 'shipment'} is ${st.toLowerCase()}.`,
        bookingId: cl.booking_id,
        bookingRef: cl.booking_ref,
        createdAt: cl.updated_at || cl.created_at,
      });
    }

    for (const m of misRes.rows) {
      const amt = `₹${Number(m.total_bill_amount || 0).toLocaleString('en-IN')}`;
      const truckLabel = m.vehicle_number || 'Dedicated Reefer';
      if (m.paid_at) {
        items.push({
          id: `mis-paid-${m.id}`,
          type: 'payment',
          category: 'payments',
          title: 'Monthly MIS Paid',
          message: `Monthly MIS for ${m.billing_month} (${truckLabel}) · ${amt} paid successfully.`,
          contractId: m.contract_id,
          misId: m.id,
          createdAt: m.paid_at,
        });
      } else if (m.client_status === 'approved') {
        items.push({
          id: `mis-app-${m.id}`,
          type: 'payment',
          category: 'payments',
          title: 'Monthly MIS Approved · Pay Now',
          message: `MIS for ${m.billing_month} (${truckLabel}) · ${amt} is approved and ready for PhonePe payment.`,
          contractId: m.contract_id,
          misId: m.id,
          createdAt: m.approved_at || m.created_at,
        });
      } else {
        items.push({
          id: `mis-gen-${m.id}`,
          type: 'payment',
          category: 'payments',
          title: 'Monthly MIS Bill Ready',
          message: `MIS for ${m.billing_month} (${truckLabel}) is ready: ${amt}. Tap to review, approve & pay.`,
          contractId: m.contract_id,
          misId: m.id,
          createdAt: m.created_at,
        });
      }
    }

    items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      unreadCount: items.length,
      notifications: items.slice(0, 40),
    };
  }

}
