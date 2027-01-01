
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { DatabaseService } from '../../database/database.service';
import { PickupArrivalDto } from './dto/pickup-arrival.dto';

@Injectable()
export class PickupArrivalService {
  constructor(private readonly db: DatabaseService) {}

  async recordArrival(
    tripId: string,
    driverUserId: string,
    dto: PickupArrivalDto,
    photo?: Express.Multer.File,
  ) {
    const client = await this.db.getPool().connect();

    try {
      await client.query('BEGIN');

      // Verify that the logged-in driver owns this assignment (fleet OR direct trip).
      const assignment = await client.query(
        `SELECT
           a.id,
           a.assignment_status
         FROM fleet_trip_assignments a
         INNER JOIN driver_profiles dp
           ON dp.id = a.driver_id
         WHERE a.trip_id = $1
           AND dp.user_id = $2
         FOR UPDATE OF a`,
        [tripId, driverUserId],
      );

      if (assignment.rows.length > 0) {
        if (assignment.rows[0].assignment_status !== 'ACCEPTED') {
          throw new BadRequestException(
            'Driver must confirm the trip assignment first',
          );
        }
      } else {
        const tripRes = await client.query(
          `SELECT id, status
           FROM trips
           WHERE (trip_ref = $1 OR trip_id = $1)
             AND driver_user_id = $2
           FOR UPDATE`,
          [tripId, driverUserId],
        );
        if (!tripRes.rows.length) {
          throw new NotFoundException(
            'Trip assignment not found for this driver',
          );
        }
        const tripStatus = String(tripRes.rows[0].status || '').toUpperCase();
        if (['OFFERED', 'PENDING', 'AWAITING_DRIVER_CONFIRMATION'].includes(tripStatus)) {
          throw new BadRequestException(
            'Driver must confirm the trip assignment first',
          );
        }
      }

      // Verify pre-cooling (or compartment layout if multi-compartment) has been confirmed.
      const multiCheck = await client.query(
        `SELECT COALESCE(is_multi_compartment, FALSE) AS is_multi
         FROM trips
         WHERE (trip_ref = $1 OR trip_id = $1)
         LIMIT 1`,
        [tripId],
      );
      const isMultiCompartment = Boolean(multiCheck.rows[0]?.is_multi);

      if (isMultiCompartment) {
        const layout = await client.query(
          `SELECT id, layout_status
           FROM trip_compartment_layouts
           WHERE trip_id = $1
             AND driver_user_id = $2`,
          [tripId, driverUserId],
        );
        if (
          !layout.rows.length ||
          layout.rows[0].layout_status !== 'CONFIRMED'
        ) {
          throw new BadRequestException(
            'Confirm the compartment layout before recording pickup arrival',
          );
        }
      } else {
        const precool = await client.query(
          `SELECT id, precooling_status
           FROM trip_precooling
           WHERE trip_id = $1
             AND driver_user_id = $2`,
          [tripId, driverUserId],
        );
        if (
          !precool.rows.length ||
          precool.rows[0].precooling_status !== 'PASSED'
        ) {
          throw new BadRequestException(
            'Complete pre-cooling verification before recording pickup arrival',
          );
        }
      }

      // Validate device timestamp.
      const arrivalTime = new Date(dto.arrivalTimestamp);

      if (Number.isNaN(arrivalTime.getTime())) {
        throw new BadRequestException(
          'Invalid arrival timestamp',
        );
      }

      if (arrivalTime.getTime() > Date.now() + 5 * 60 * 1000) {
        throw new BadRequestException(
          'Arrival timestamp cannot be more than 5 minutes in the future',
        );
      }

      // If arrival was already recorded, return nextStep idempotently
      const existing = await client.query(
        `SELECT id, detention_free_window_minutes, detention_rate_per_hour_inr, server_checkin_at
         FROM trip_pickup_arrivals
         WHERE trip_id = $1
         FOR UPDATE`,
        [tripId],
      );

      if (existing.rows.length) {
        const prev = existing.rows[0];
        const hmRes = await client.query(
          `SELECT b.hiring_model::text AS hiring_model
           FROM bookings b
           LEFT JOIN trips t ON t.booking_id = b.id
           WHERE b.booking_ref = $1 OR b.id::text = $1 OR t.trip_ref = $1 OR t.trip_id = $1
           LIMIT 1`,
          [tripId],
        );
        const hm = String(hmRes.rows[0]?.hiring_model || '').toLowerCase();
        const isLocalSpot = ['on_call', 'local_spot_hire', 'point_to_point'].includes(hm);
        await client.query('COMMIT');
        return {
          success: true,
          message: 'Pickup arrival already recorded.',
          data: {
            tripId,
            arrivalLocationName: null,
            actualDeadheadKm: null,
            detentionFreeWindowMinutes: prev.detention_free_window_minutes,
            detentionRatePerHourInr: Number(prev.detention_rate_per_hour_inr || 0),
            detentionClockStartedAt: prev.server_checkin_at,
            nextStep: isLocalSpot ? 'LOADING' : 'CARGO_CONDITION_CHECK',
          },
        };
      }

      // Save arrival and start the server-side detention clock.
      const result = await client.query(
        `INSERT INTO trip_pickup_arrivals (
           trip_id,
           driver_user_id,
           arrival_latitude,
           arrival_longitude,
           arrival_timestamp,
           server_checkin_at,
           odometer_at_pickup_km,
           dock_number,
           arrival_notes,
           shipper_delay_photo_name,
           shipper_delay_photo_type,
           shipper_delay_photo,
           detention_free_window_minutes,
           detention_rate_per_hour_inr
         )
         VALUES (
           $1, $2, $3, $4, $5, NOW(), $6, $7, $8,
           $9, $10, $11, 30, 250
         )
         RETURNING
           id,
           server_checkin_at,
           detention_free_window_minutes,
           detention_rate_per_hour_inr`,
        [
          tripId,
          driverUserId,
          dto.arrivalLatitude,
          dto.arrivalLongitude,
          arrivalTime.toISOString(),
          dto.odometerAtPickupKm,
          dto.dockNumber,
          dto.arrivalNotes || null,
          photo?.originalname || null,
          photo?.mimetype || null,
          photo ? Buffer.from(photo.buffer) : null,
        ],
      );

      await client.query('COMMIT');

      const saved = result.rows[0];

      const hmRes = await client.query(
        `SELECT b.hiring_model::text AS hiring_model
         FROM bookings b
         LEFT JOIN trips t ON t.booking_id = b.id
         WHERE b.booking_ref = $1 OR b.id::text = $1 OR t.trip_ref = $1 OR t.trip_id = $1
         LIMIT 1`,
        [tripId],
      );
      const hm = String(hmRes.rows[0]?.hiring_model || '').toLowerCase();
      const isLocalSpot = ['on_call', 'local_spot_hire', 'point_to_point'].includes(hm);

      return {
        success: true,
        message: 'Pickup arrival recorded. Detention clock started.',
        data: {
          tripId,
          arrivalLocationName: null,
          actualDeadheadKm: null,
          detentionFreeWindowMinutes:
            saved.detention_free_window_minutes,
          detentionRatePerHourInr:
            Number(saved.detention_rate_per_hour_inr),
          detentionClockStartedAt:
            saved.server_checkin_at,
          nextStep: isLocalSpot ? 'LOADING' : 'CARGO_CONDITION_CHECK',
        },
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
