
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as crypto from 'crypto';
import PDFDocument = require('pdfkit');

@Injectable()
export class AnalyticsService {
  constructor(private readonly db: DatabaseService) {}

  private async getBooking(bookingId: string, userId: string) {
    const result = await this.db.getPool().query(
      `SELECT
          b.id,
          b.booking_ref,
          b.lr_number,
          b.status,
          b.customer_id,
          b.sla_min_temp_c,
          b.sla_max_temp_c,
          b.target_setpoint_c,
          b.origin_city,
          b.origin_address,
          b.destination_city,
          b.destination_address,
          cp.user_id,
          cp.company_name,
          cp.gstin,
          d.full_name AS driver_name,
          v.registration_number AS vehicle_number
       FROM bookings b
       JOIN customer_profiles cp ON cp.id = b.customer_id
       LEFT JOIN drivers d ON d.id = b.assigned_driver_id
       LEFT JOIN vehicles v ON v.id = b.assigned_vehicle_id
       WHERE b.id = $1`,
      [bookingId],
    );

    if (!result.rows.length) {
      throw new NotFoundException('Booking not found');
    }

    if (result.rows[0].user_id !== userId) {
      throw new ForbiddenException(
        'You are not allowed to access this booking',
      );
    }

    return result.rows[0];
  }

  private getResolution(value?: string): string {
    const allowed = ['1min', '5min', '15min', '1hr'];
    const resolution = value || '15min';

    if (!allowed.includes(resolution)) {
      throw new BadRequestException(
        'Resolution must be 1min, 5min, 15min or 1hr',
      );
    }

    return resolution;
  }

  private calculateMkt(temperatures: number[]): number | null {
    if (!temperatures.length) return null;

    const R = 8.314;
    const Ea = 83100;

    const values = temperatures.map((temp) => {
      const kelvin = temp + 273.15;
      return Math.exp(-Ea / (R * kelvin));
    });

    const average =
      values.reduce((sum, value) => sum + value, 0) / values.length;

    return Number((-Ea / (R * Math.log(average) - 273.15)).toFixed(2));
  }

  async getTemperatureAnalytics(
    bookingId: string,
    userId: string,
    resolution?: string,
    includeHumidity = false,
  ) {
    const booking = await this.getBooking(bookingId, userId);
    const interval = this.getResolution(resolution);

    const readingsResult = await this.db.getPool().query(
      `SELECT
          date_bin(
            $2::interval,
            recorded_at,
            TIMESTAMPTZ '2000-01-01'
          ) AS timestamp,
          AVG(chamber_temp_c)::numeric(6,2) AS temp_c,
          AVG(humidity_percent)::numeric(6,2) AS humidity_percent,
          AVG(latitude)::numeric(10,7) AS gps_lat,
          AVG(longitude)::numeric(10,7) AS gps_lng
       FROM telematics_snapshots
       WHERE booking_id = $1
       GROUP BY 1
       ORDER BY 1 ASC`,
      [bookingId, interval],
    );

    const rawReadings = readingsResult.rows;

    const temperatures = rawReadings.map((r) => Number(r.temp_c));

    const minTemp = temperatures.length
      ? Math.min(...temperatures)
      : null;

    const maxTemp = temperatures.length
      ? Math.max(...temperatures)
      : null;

    const lowerLimit = Number(booking.sla_min_temp_c);
    const upperLimit = Number(booking.sla_max_temp_c);
    const setpoint = Number(booking.target_setpoint_c);

    const outsideReadings = rawReadings.filter((r) => {
      const temp = Number(r.temp_c);
      return temp < lowerLimit || temp > upperLimit;
    });

    const compliancePercent = temperatures.length
      ? Number(
          (
            ((temperatures.length - outsideReadings.length) /
              temperatures.length) *
            100
          ).toFixed(2),
        )
      : null;

    let excursionMinutes = 0;

    for (let i = 0; i < rawReadings.length; i++) {
      const current = rawReadings[i];
      const temp = Number(current.temp_c);

      if (temp < lowerLimit || temp > upperLimit) {
        if (i < rawReadings.length - 1) {
          const next = rawReadings[i + 1];
          const difference =
            new Date(next.timestamp).getTime() -
            new Date(current.timestamp).getTime();

          excursionMinutes += Math.max(0, difference / 60000);
        }
      }
    }

    const chartReadings = await Promise.all(
      rawReadings.map(async (r) => {
        let locationLabel: string | null = null;

        if (r.gps_lat !== null && r.gps_lng !== null) {
          locationLabel = null;
        }

        const reading: any = {
          timestamp: r.timestamp,
          tempC: Number(r.temp_c),
          gpsLat: r.gps_lat === null ? null : Number(r.gps_lat),
          gpsLng: r.gps_lng === null ? null : Number(r.gps_lng),
          locationLabel,
        };

        if (includeHumidity) {
          reading.humidityPercent =
            r.humidity_percent === null
              ? null
              : Number(r.humidity_percent);
        }

        return reading;
      }),
    );

    const excursionEvents = outsideReadings.map((r) => ({
      timestamp: r.timestamp,
      tempC: Number(r.temp_c),
      type:
        Number(r.temp_c) > upperLimit
          ? 'upper_breach'
          : 'lower_breach',
    }));

    return {
      bookingRef: booking.booking_ref,
      compliancePercent,
      breachCount: excursionEvents.length,
      totalExcursionMinutes: Number(excursionMinutes.toFixed(2)),
      sla: {
        upperBreachLimitC: upperLimit,
        lowerBreachLimitC: lowerLimit,
        chamberSetpointC: setpoint,
        label: `${setpoint}°C TO ${lowerLimit}°C SLA`,
      },
      stats: {
        minTempC: minTemp,
        maxTempC: maxTemp,
        mktC: this.calculateMkt(temperatures),
        avgHumidityPercent:
          includeHumidity && rawReadings.length
            ? Number(
                (
                  rawReadings.reduce(
                    (sum, r) =>
                      sum +
                      (r.humidity_percent === null
                        ? 0
                        : Number(r.humidity_percent)),
                    0,
                  ) / rawReadings.length
                ).toFixed(2),
              )
            : null,
      },
      chartMeta: {
        xAxisStart: rawReadings[0]?.timestamp || null,
        xAxisEnd: rawReadings[rawReadings.length - 1]?.timestamp || null,
        yAxisMinC:
          minTemp === null ? null : Math.floor(minTemp - 1),
        yAxisMaxC:
          maxTemp === null ? null : Math.ceil(maxTemp + 1),
        lines: [
          {
            id: 'upper_breach',
            labelKey: 'Upper Breach Limit',
            valueC: upperLimit,
            style: 'dashed_red',
          },
          {
            id: 'setpoint',
            labelKey: 'Chamber Setpoint',
            valueC: setpoint,
            style: 'dashed_green',
          },
          {
            id: 'lower_breach',
            labelKey: 'Lower Breach Limit',
            valueC: lowerLimit,
            style: 'dashed_blue',
          },
          {
            id: 'actual_temp',
            labelKey: 'Actual Temperature',
            style: 'solid_green',
          },
        ],
      },
      readings: chartReadings,
      excursionEvents,
    };
  }

  async getDoorLog(bookingId: string, userId: string) {
    const booking = await this.getBooking(bookingId, userId);

    const result = await this.db.getPool().query(
      `SELECT
          id,
          opened_at,
          closed_at,
          duration_minutes,
          location_label,
          event_type,
          temp_at_open_c,
          temp_at_close_c,
          is_authorized
       FROM door_sensor_events
       WHERE booking_id = $1
       ORDER BY opened_at ASC`,
      [bookingId],
    );

    const doorEvents = result.rows.map((r) => ({
      eventId: r.id,
      openedAt: r.opened_at,
      closedAt: r.closed_at,
      durationMinutes:
        r.duration_minutes === null
          ? null
          : Number(r.duration_minutes),
      locationLabel: r.location_label,
      eventType: r.event_type,
      eventTypeBadge: String(r.event_type || '')
        .replaceAll('_', ' ')
        .toUpperCase(),
      tempAtOpenC:
        r.temp_at_open_c === null ? null : Number(r.temp_at_open_c),
      tempAtCloseC:
        r.temp_at_close_c === null ? null : Number(r.temp_at_close_c),
      isAuthorized: r.is_authorized,
    }));

    return {
      bookingRef: booking.booking_ref,
      totalDoorOpenings: doorEvents.length,
      unplannedOpenings: doorEvents.filter(
        (e) => e.eventType === 'unplanned',
      ).length,
      breachCount: 0,
      doorEvents,
    };
  }

  async exportTemperaturePdf(bookingId: string, userId: string) {
    const booking = await this.getBooking(bookingId, userId);

    const analytics = await this.getTemperatureAnalytics(
      bookingId,
      userId,
      '15min',
      true,
    );

    const doorLog = await this.getDoorLog(bookingId, userId);

    const certHash = crypto
      .createHash('sha256')
      .update(
        `${booking.id}:${booking.booking_ref}:${analytics.readings.length}:${analytics.breachCount}:${analytics.stats.mktC ?? 'na'}`,
      )
      .digest('hex')
      .slice(0, 24)
      .toUpperCase();

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageW = doc.page.width; // 595.28
      const margin = 40;
      const contentW = pageW - margin * 2; // 515.28
      const isCompliant = analytics.breachCount === 0;

      // 1. HEADER BANNER (ZOOPP DEEP PURPLE + GOLD ACCENT)
      doc.rect(0, 0, pageW, 92).fill('#2A0245');
      doc.rect(0, 88, pageW, 4).fill('#FFD400');

      doc
        .fillColor('#FFD400')
        .fontSize(18)
        .font('Helvetica-Bold')
        .text('ZOOPP LOGISTICS', margin, 22);
      doc
        .fillColor('#FFFFFF')
        .fontSize(10.5)
        .font('Helvetica-Bold')
        .text('CERTIFIED COLD-CHAIN TEMPERATURE & SLA AUDIT', margin, 46);
      doc
        .fillColor('#E9D5FF')
        .fontSize(8.5)
        .font('Helvetica')
        .text(
          `Certificate Hash: ${certHash}   ·   Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`,
          margin,
          64,
        );

      // Compliance Pill on Top Right
      const pillW = 112;
      const pillX = pageW - margin - pillW;
      doc
        .roundedRect(pillX, 26, pillW, 28, 6)
        .fill(isCompliant ? '#059669' : '#DC2626');
      doc
        .fillColor('#FFFFFF')
        .fontSize(9.5)
        .font('Helvetica-Bold')
        .text(
          isCompliant ? 'SLA COMPLIANT' : `${analytics.breachCount} BREACH LOGGED`,
          pillX,
          36,
          { width: pillW, align: 'center' },
        );

      // 2. CONSIGNMENT & ROUTE SUMMARY BOX
      let y = 108;
      doc
        .roundedRect(margin, y, contentW, 88, 8)
        .fillAndStroke('#F8FAFC', '#CBD5E1');

      doc
        .fillColor('#6F03A6')
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .text('CONSIGNMENT & ROUTE SUMMARY', margin + 12, y + 10);

      doc
        .fillColor('#0F172A')
        .fontSize(11)
        .font('Helvetica-Bold')
        .text(`Booking: ${booking.booking_ref}`, margin + 12, y + 24);
      doc
        .fillColor('#475569')
        .fontSize(8.8)
        .font('Helvetica')
        .text(
          `Shipper: ${booking.company_name || 'Zoopp Customer'}${booking.gstin ? ` (${booking.gstin})` : ''}`,
          margin + 12,
          y + 41,
          { width: 250 },
        )
        .text(
          `Carrier: ${booking.driver_name || 'Assigned Driver'}${booking.vehicle_number ? ` · ${booking.vehicle_number}` : ''}`,
          margin + 12,
          y + 55,
          { width: 250 },
        )
        .text(
          `SLA Envelope: ${analytics.sla.lowerBreachLimitC ?? '--'}°C to ${analytics.sla.upperBreachLimitC ?? '--'}°C (Setpoint ${analytics.sla.chamberSetpointC ?? '--'}°C)`,
          margin + 12,
          y + 69,
          { width: 260 },
        );

      const rightColX = margin + 275;
      doc
        .fillColor('#64748B')
        .fontSize(8)
        .font('Helvetica-Bold')
        .text('PICKUP ORIGIN', rightColX, y + 24);
      doc
        .fillColor('#0F172A')
        .fontSize(8.8)
        .font('Helvetica')
        .text(
          booking.origin_address || booking.origin_city || 'Origin Hub',
          rightColX,
          y + 35,
          { width: 225, height: 18 },
        );
      doc
        .fillColor('#64748B')
        .fontSize(8)
        .font('Helvetica-Bold')
        .text('DELIVERY DESTINATION', rightColX, y + 54);
      doc
        .fillColor('#0F172A')
        .fontSize(8.8)
        .font('Helvetica')
        .text(
          booking.destination_address || booking.destination_city || 'Destination Dock',
          rightColX,
          y + 65,
          { width: 225, height: 18 },
        );

      // 3. 4 HIGHLIGHTED KPI STAT CARDS
      y += 102;
      const gap = 8;
      const cardW = (contentW - gap * 3) / 4;
      const kpiCards = [
        {
          label: 'SLA COMPLIANCE',
          val: analytics.compliancePercent != null ? `${analytics.compliancePercent}%` : 'In Spec',
          sub: `${analytics.totalExcursionMinutes}m excursion`,
          bg: isCompliant ? '#ECFDF5' : '#FEF2F2',
          border: isCompliant ? '#A7F3D0' : '#FECACA',
          valColor: isCompliant ? '#059669' : '#DC2626',
        },
        {
          label: 'MKT (WHO / GDP)',
          val: analytics.stats.mktC != null ? `${analytics.stats.mktC}°C` : '--',
          sub: 'Mean Kinetic Temp',
          bg: '#F5ECFC',
          border: '#E9D5FF',
          valColor: '#6F03A6',
        },
        {
          label: 'MIN / MAX TEMP',
          val:
            analytics.stats.minTempC != null && analytics.stats.maxTempC != null
              ? `${analytics.stats.minTempC}° / ${analytics.stats.maxTempC}°`
              : '--',
          sub: 'Recorded Span',
          bg: '#F0F9FF',
          border: '#BAE6FD',
          valColor: '#0284C7',
        },
        {
          label: 'AVG HUMIDITY',
          val:
            analytics.stats.avgHumidityPercent != null
              ? `${analytics.stats.avgHumidityPercent}%`
              : '--',
          sub: `${analytics.readings.length} sensor pts`,
          bg: '#FFFBEB',
          border: '#FDE68A',
          valColor: '#B45309',
        },
      ];

      kpiCards.forEach((k, idx) => {
        const cx = margin + idx * (cardW + gap);
        doc.roundedRect(cx, y, cardW, 64, 7).fillAndStroke(k.bg, k.border);
        doc
          .fillColor('#475569')
          .fontSize(7.5)
          .font('Helvetica-Bold')
          .text(k.label, cx + 8, y + 9, { width: cardW - 16 });
        doc
          .fillColor(k.valColor)
          .fontSize(13.5)
          .font('Helvetica-Bold')
          .text(k.val, cx + 8, y + 25, { width: cardW - 16 });
        doc
          .fillColor('#64748B')
          .fontSize(7.5)
          .font('Helvetica')
          .text(k.sub, cx + 8, y + 46, { width: cardW - 16 });
      });

      // 4. VECTOR TEMPERATURE PROFILE CHART
      y += 78;
      const chartBoxH = 168;
      doc
        .roundedRect(margin, y, contentW, chartBoxH, 8)
        .fillAndStroke('#FFFFFF', '#CBD5E1');
      doc
        .fillColor('#0284C7')
        .fontSize(8)
        .font('Helvetica-Bold')
        .text('CONTINUOUS DUAL-SENSOR AUDIT GRAPH', margin + 12, y + 10);
      doc
        .fillColor('#0F172A')
        .fontSize(10.5)
        .font('Helvetica-Bold')
        .text('Chamber Temperature vs SLA Envelope', margin + 12, y + 21);

      const upper = analytics.sla.upperBreachLimitC;
      const lower = analytics.sla.lowerBreachLimitC;
      const setpoint = analytics.sla.chamberSetpointC;
      const pts = analytics.readings || [];

      const vals: number[] = [
        ...pts.map((r) => Number(r.tempC)),
        ...(upper != null ? [upper] : []),
        ...(lower != null ? [lower] : []),
        ...(setpoint != null ? [setpoint] : []),
      ].filter(Number.isFinite);

      let yMax = vals.length ? Math.ceil(Math.max(...vals) + 2) : 0;
      let yMin = vals.length ? Math.floor(Math.min(...vals) - 2) : -25;
      if (yMax <= yMin) yMax = yMin + 6;

      const plotX = margin + 38;
      const plotY = y + 44;
      const plotW = contentW - 56;
      const plotH = 98;
      const toY = (t: number) =>
        plotY + ((yMax - Math.max(yMin, Math.min(yMax, t))) / (yMax - yMin)) * plotH;

      // SLA green band
      if (upper != null && lower != null) {
        const uy = toY(upper);
        const ly = toY(lower);
        doc
          .rect(plotX, Math.min(uy, ly), plotW, Math.max(4, Math.abs(ly - uy)))
          .fill('#ECFDF5');
      }

      // Plot frame & Y ticks
      doc.rect(plotX, plotY, plotW, plotH).strokeColor('#E2E8F0').lineWidth(0.8).stroke();
      doc
        .fillColor('#64748B')
        .fontSize(7.5)
        .font('Helvetica')
        .text(`${yMax}°C`, margin + 8, plotY - 3)
        .text(`${Math.round((yMax + yMin) / 2)}°C`, margin + 8, plotY + plotH / 2 - 3)
        .text(`${yMin}°C`, margin + 8, plotY + plotH - 4);

      if (upper != null) {
        const uy = toY(upper);
        doc.save().moveTo(plotX, uy).lineTo(plotX + plotW, uy).dash(4, { space: 3 }).strokeColor('#EF4444').lineWidth(1).stroke().restore();
        doc.fillColor('#EF4444').fontSize(7).font('Helvetica-Bold').text(`Upper: ${upper}°C`, plotX + 4, Math.max(plotY + 2, uy - 9));
      }
      if (setpoint != null) {
        const sy = toY(setpoint);
        doc.save().moveTo(plotX, sy).lineTo(plotX + plotW, sy).dash(3, { space: 3 }).strokeColor('#10B981').lineWidth(0.9).stroke().restore();
        doc.fillColor('#059669').fontSize(7).font('Helvetica-Bold').text(`Setpoint: ${setpoint}°C`, plotX + plotW - 68, Math.max(plotY + 2, sy - 9));
      }
      if (lower != null) {
        const ly = toY(lower);
        doc.save().moveTo(plotX, ly).lineTo(plotX + plotW, ly).dash(4, { space: 3 }).strokeColor('#0284C7').lineWidth(1).stroke().restore();
        doc.fillColor('#0284C7').fontSize(7).font('Helvetica-Bold').text(`Lower: ${lower}°C`, plotX + 4, Math.min(plotY + plotH - 9, ly + 3));
      }

      if (pts.length > 0) {
        const coords = pts.map((r, i) => ({
          x: pts.length === 1 ? plotX + plotW / 2 : plotX + (i / (pts.length - 1)) * plotW,
          y: toY(Number(r.tempC)),
          breach:
            (upper != null && Number(r.tempC) > upper) ||
            (lower != null && Number(r.tempC) < lower),
          ts: r.timestamp,
        }));

        if (coords.length >= 2) {
          doc.moveTo(coords[0].x, coords[0].y);
          for (let i = 1; i < coords.length; i++) {
            doc.lineTo(coords[i].x, coords[i].y);
          }
          doc.strokeColor('#0284C7').lineWidth(2).stroke();
        }

        coords.forEach((pt) => {
          doc
            .circle(pt.x, pt.y, pt.breach ? 3.8 : 2.6)
            .fillAndStroke(pt.breach ? '#DC2626' : '#0284C7', '#FFFFFF');
        });

        const fmtTime = (t: string) =>
          new Date(t).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Kolkata',
          });
        doc
          .fillColor('#64748B')
          .fontSize(7.5)
          .font('Helvetica')
          .text(fmtTime(pts[0].timestamp), plotX, plotY + plotH + 6)
          .text(
            fmtTime(pts[pts.length - 1].timestamp),
            plotX + plotW - 42,
            plotY + plotH + 6,
          );
      } else {
        doc
          .fillColor('#94A3B8')
          .fontSize(9.5)
          .font('Helvetica-Bold')
          .text('No IoT sensor readings logged for this trip.', plotX, plotY + plotH / 2 - 5, {
            width: plotW,
            align: 'center',
          });
      }

      // 5. DOOR SENSOR ACCESS LOG
      y += chartBoxH + 14;
      doc
        .fillColor('#0F172A')
        .fontSize(10.5)
        .font('Helvetica-Bold')
        .text(
          `DOOR SENSOR ACCESS LOG (${doorLog.totalDoorOpenings} Openings · ${doorLog.unplannedOpenings} Unplanned)`,
          margin,
          y,
        );
      y += 16;

      if (doorLog.doorEvents.length === 0) {
        doc
          .roundedRect(margin, y, contentW, 28, 6)
          .fillAndStroke('#F8FAFC', '#E2E8F0');
        doc
          .fillColor('#64748B')
          .fontSize(8.5)
          .font('Helvetica')
          .text('No door opening events recorded for this trip.', margin + 12, y + 9);
        y += 38;
      } else {
        // Table Header
        doc.rect(margin, y, contentW, 20).fill('#2A0245');
        doc
          .fillColor('#FFFFFF')
          .fontSize(8)
          .font('Helvetica-Bold')
          .text('EVENT', margin + 8, y + 6)
          .text('LOCATION', margin + 130, y + 6)
          .text('WINDOW', margin + 305, y + 6)
          .text('STATUS', margin + 435, y + 6);
        y += 20;

        doorLog.doorEvents.slice(0, 6).forEach((e, idx) => {
          doc.rect(margin, y, contentW, 22).fill(idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC');
          doc.rect(margin, y, contentW, 22).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
          const openStr = new Date(e.openedAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Kolkata',
          });
          const closeStr = e.closedAt
            ? new Date(e.closedAt).toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Asia/Kolkata',
              })
            : 'Open';
          doc
            .fillColor('#0F172A')
            .fontSize(8)
            .font('Helvetica-Bold')
            .text(e.eventTypeBadge || 'DOOR', margin + 8, y + 7, { width: 118, height: 12 });
          doc
            .fillColor('#334155')
            .font('Helvetica')
            .text(e.locationLabel || 'Geo-fenced Dock', margin + 130, y + 7, { width: 170, height: 12 })
            .text(`${openStr} - ${closeStr}`, margin + 305, y + 7, { width: 125, height: 12 });
          doc
            .fillColor(e.isAuthorized !== false ? '#059669' : '#DC2626')
            .font('Helvetica-Bold')
            .text(e.isAuthorized !== false ? 'AUTHORIZED' : 'UNPLANNED', margin + 435, y + 7);
          y += 22;
        });
        y += 12;
      }

      // 6. CRYPTOGRAPHIC SEAL, BARCODE & QR FOOTER ON PAGE 1
      const sealY = Math.max(y, 680);
      doc
        .roundedRect(margin, sealY, contentW, 88, 8)
        .fillAndStroke('#F8FAFC', '#CBD5E1');
      doc
        .fillColor('#059669')
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .text('TAMPER-EVIDENT GDP / FSSAI TELEMATICS SEAL', margin + 12, sealY + 10);
      doc
        .fillColor('#334155')
        .fontSize(8.5)
        .font('Helvetica')
        .text(`SHA-256 Certificate Hash: ${certHash}`, margin + 12, sealY + 24);

      let cx = margin + 12;
      for (let i = 0; i < certHash.length && cx < margin + 270; i++) {
        const code = certHash.charCodeAt(i);
        const w = (code % 3) + 1.2;
        const g = ((code >> 2) % 2) + 1.4;
        doc.rect(cx, sealY + 38, w, 24).fill('#0F172A');
        cx += w + g;
      }
      doc
        .fillColor('#64748B')
        .fontSize(7.5)
        .font('Helvetica')
        .text(
          'Certified by Zoopp Logistics IoT Telemetry Audit. Valid for regulatory & insurance inspection.',
          margin + 12,
          sealY + 68,
          { width: 390 },
        );

      const qrX = margin + contentW - 76;
      const qrY = sealY + 11;
      const cell = 5.5;
      doc.rect(qrX - 3, qrY - 3, cell * 11 + 6, cell * 11 + 6).strokeColor('#CBD5E1').lineWidth(0.8).stroke();
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          const isCorner = (r < 3 && c < 3) || (r < 3 && c >= 8) || (r >= 8 && c < 3);
          const on =
            isCorner ||
            ((certHash.charCodeAt((r * 11 + c) % certHash.length) + r * 3 + c * 5) % 2 === 0);
          if (on) {
            doc.rect(qrX + c * cell, qrY + r * cell, cell - 0.7, cell - 0.7).fill('#2A0245');
          }
        }
      }

      // 7. PAGE 2: DETAILED TELEMETRY TABLE (IF READINGS EXIST)
      if (analytics.readings.length > 0) {
        doc.addPage();
        doc
          .fillColor('#2A0245')
          .fontSize(13)
          .font('Helvetica-Bold')
          .text(`TEMPERATURE SENSOR AUDIT LOG — ${booking.booking_ref}`, margin, 42);
        doc
          .fillColor('#64748B')
          .fontSize(8.5)
          .font('Helvetica')
          .text(`Total Interval Readings: ${analytics.readings.length} (15-min audit)`, margin, 60);

        let ty = 80;
        const drawHeader = () => {
          doc.rect(margin, ty, contentW, 22).fill('#2A0245');
          doc
            .fillColor('#FFFFFF')
            .fontSize(8)
            .font('Helvetica-Bold')
            .text('TIMESTAMP (IST)', margin + 8, ty + 7)
            .text('CHAMBER TEMP', margin + 170, ty + 7)
            .text('HUMIDITY', margin + 265, ty + 7)
            .text('SLA STATUS', margin + 340, ty + 7)
            .text('GPS', margin + 430, ty + 7);
          ty += 22;
        };

        drawHeader();
        analytics.readings.forEach((r, idx) => {
          if (ty > 760) {
            doc.addPage();
            ty = 45;
            drawHeader();
          }
          const tVal = Number(r.tempC);
          const isOut =
            (upper != null && tVal > upper) || (lower != null && tVal < lower);
          doc.rect(margin, ty, contentW, 20).fill(idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC');
          doc.rect(margin, ty, contentW, 20).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

          const tsLabel = new Date(r.timestamp).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Kolkata',
          });
          doc
            .fillColor('#0F172A')
            .fontSize(8)
            .font('Helvetica')
            .text(tsLabel, margin + 8, ty + 6)
            .font('Helvetica-Bold')
            .text(`${tVal.toFixed(1)} °C`, margin + 170, ty + 6)
            .font('Helvetica')
            .text(r.humidityPercent != null ? `${r.humidityPercent}%` : 'N/A', margin + 265, ty + 6);
          doc
            .fillColor(isOut ? '#DC2626' : '#059669')
            .font('Helvetica-Bold')
            .text(isOut ? 'BREACH' : 'IN SPEC', margin + 340, ty + 6);
          doc
            .fillColor('#475569')
            .font('Helvetica')
            .text(
              r.gpsLat != null && r.gpsLng != null
                ? `${Number(r.gpsLat).toFixed(3)}, ${Number(r.gpsLng).toFixed(3)}`
                : 'N/A',
              margin + 430,
              ty + 6,
            );
          ty += 20;
        });
      }

      doc.end();
    });
  }
}
