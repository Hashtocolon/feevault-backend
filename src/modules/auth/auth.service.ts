import {
  Injectable,
  OnModuleInit,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(private readonly db: DatabaseService) {}

  async onModuleInit() {
    try {
      await this.db.query(`
        CREATE TABLE IF NOT EXISTS revoked_tokens (
          token_hash VARCHAR(64) PRIMARY KEY,
          user_id UUID,
          device_id TEXT,
          expires_at TIMESTAMPTZ,
          revoked_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
    } catch (err) {
      // Non-fatal if DB permissions restrict DDL
    }
  }

  private hashToken(val: string): string {
    return crypto.createHash('sha256').update(val).digest('hex');
  }

  private normalizeMobile(raw: string): string {
    const clean = raw.trim();
    return clean.startsWith('+91') ? clean : `+91${clean}`;
  }

  async sendOtp(rawMobile: string, channel = 'sms', role = 'customer') {
    const mobileNumber = this.normalizeMobile(rawMobile);
    const bypassRateLimit =
      process.env.NODE_ENV !== 'production' ||
      process.env.OTP_DISABLE_RATE_LIMIT === 'true';

    if (!bypassRateLimit) {
      // Rate limit 1: 30-second resend cooldown
      const recentRes = await this.db.query(
        `SELECT EXTRACT(EPOCH FROM (NOW() - created_at)) AS elapsed_s
         FROM auth_otps
         WHERE mobile_number = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [mobileNumber],
      );
      const elapsed = recentRes.rows[0]?.elapsed_s;
      if (elapsed !== undefined && Number(elapsed) < 30) {
        const retryAfterSeconds = Math.max(1, Math.ceil(30 - Number(elapsed)));
        throw new HttpException(
          {
            code: 'OTP_COOLDOWN',
            message: `Please wait ${retryAfterSeconds}s before requesting another OTP.`,
            retryAfterSeconds,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      // Rate limit 2: Max 5 OTP sends per hour
      const hourlyRes = await this.db.query(
        `SELECT COUNT(*)::int AS cnt
         FROM auth_otps
         WHERE mobile_number = $1
           AND created_at > NOW() - INTERVAL '1 hour'`,
        [mobileNumber],
      );
      if (Number(hourlyRes.rows[0]?.cnt || 0) >= 5) {
        throw new HttpException(
          {
            code: 'OTP_HOURLY_LIMIT',
            message: 'Maximum OTP limit reached for this hour. Please try again later.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = this.hashToken(otp);
    const expiresInSeconds = 300;
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);

    const insertRes = await this.db.query(
      `INSERT INTO auth_otps (mobile_number, otp_hash, channel, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [mobileNumber, otpHash, channel || 'sms', expiresAt],
    );

    const otpSessionId = insertRes.rows[0]?.id;
    const digits10 = mobileNumber.slice(-10);
    const maskedDestination = `+91 ${digits10.slice(0, 5)} •••••`;
    const isLiveSms = process.env.SMS_PROVIDER === 'live';

    return {
      status: 'otp_sent',
      otpSessionId,
      mobileNumber,
      maskedDestination,
      channel: channel || 'sms',
      expiresInSeconds,
      resendAvailableInSeconds: 30,
      ...(isLiveSms ? {} : { devOtp: otp, otp }),
    };
  }

  async verifyOtp(
    rawMobile: string,
    otpCode: string,
    role = 'customer',
    otpSessionId?: string,
    deviceId?: string,
    meta?: {
      deviceType?: string;
      appVersion?: string;
      fcmToken?: string;
      preferredLanguage?: string;
      acceptedTerms?: boolean;
    },
  ) {
    const mobileNumber = this.normalizeMobile(rawMobile);
    const otpHash = this.hashToken(otpCode);
    const normalizedRole = role === 'driver' ? 'driver' : 'customer';

    const isUuid =
      otpSessionId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(otpSessionId);

    const otpLookup = isUuid
      ? await this.db.query(
          `SELECT * FROM auth_otps
           WHERE id = $1::uuid AND mobile_number = $2 AND verified_at IS NULL
           LIMIT 1`,
          [otpSessionId, mobileNumber],
        )
      : await this.db.query(
          `SELECT * FROM auth_otps
           WHERE mobile_number = $1 AND verified_at IS NULL
           ORDER BY created_at DESC
           LIMIT 1`,
          [mobileNumber],
        );

    const otpRow = otpLookup.rows[0];
    if (!otpRow) {
      throw new BadRequestException({
        code: 'WRONG_OTP',
        message: 'No active OTP found. Please request a new OTP.',
      });
    }

    const attempts = Number(otpRow.attempts_count || 0);
    if (attempts >= 5) {
      throw new HttpException(
        {
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Too many wrong OTP attempts. Please request a new OTP.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (new Date(otpRow.expires_at) <= new Date()) {
      throw new BadRequestException({
        code: 'EXPIRED_OTP',
        message: 'This OTP has expired. Please request a new OTP.',
      });
    }

    if (otpRow.otp_hash !== otpHash) {
      const nextAttempts = attempts + 1;
      await this.db.query(
        `UPDATE auth_otps SET attempts_count = $1 WHERE id = $2`,
        [nextAttempts, otpRow.id],
      );
      if (nextAttempts >= 5) {
        throw new HttpException(
          {
            code: 'TOO_MANY_ATTEMPTS',
            message: 'Too many wrong OTP attempts. Please request a new OTP.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException({
        code: 'WRONG_OTP',
        message: 'Incorrect OTP. Please try again.',
        remainingAttempts: 5 - nextAttempts,
      });
    }

    await this.db.query(
      `UPDATE auth_otps SET verified_at = NOW() WHERE id = $1`,
      [otpRow.id],
    );

    let userRes = await this.db.query(
      `SELECT * FROM users WHERE mobile_number = $1 AND role = $2 LIMIT 1`,
      [mobileNumber, normalizedRole],
    );

    let user = userRes.rows[0];
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const insertRes = await this.db.query(
        `INSERT INTO users (mobile_number, role, is_active, preferred_language, terms_accepted_at)
         VALUES ($1, $2, TRUE, $3, $4)
         RETURNING *`,
        [
          mobileNumber,
          normalizedRole,
          meta?.preferredLanguage || 'en',
          meta?.acceptedTerms ? new Date() : null,
        ],
      );
      user = insertRes.rows[0];
    } else {
      if (!user.is_active) {
        throw new ForbiddenException({
          code: 'ACCOUNT_BLOCKED',
          message: 'Your account has been suspended or deactivated. Contact Zoopp Support.',
        });
      }
      if (meta?.preferredLanguage || meta?.acceptedTerms) {
        await this.db.query(
          `UPDATE users
           SET preferred_language = COALESCE($2, preferred_language),
               terms_accepted_at = COALESCE($3, terms_accepted_at)
           WHERE id = $1`,
          [
            user.id,
            meta?.preferredLanguage || null,
            meta?.acceptedTerms ? new Date() : null,
          ],
        );
      }
    }

    if (deviceId || meta?.fcmToken) {
      await this.registerDevice(user.id, normalizedRole, {
        deviceId: deviceId || 'default-device',
        deviceType: meta?.deviceType,
        appVersion: meta?.appVersion,
        fcmToken: meta?.fcmToken,
      }).catch(() => {});
    }

    const consentRes = await this.db.query(
      `SELECT id FROM dpdp_consents WHERE user_id = $1 LIMIT 1`,
      [user.id],
    );
    const hasConsent = consentRes.rows.length > 0;

    let profile: any = null;
    let driver: any = null;
    let isProfileComplete = false;
    let nextStep = 'HOME';
    let nextScreen = 'home';
    let onboardingStep = 'HOME';

    if (user.role === 'driver') {
      const driverRes = await this.db.query(
        `SELECT id, full_name, partner_role, partner_status, kyc_status, assigned_vehicle_id, terms_accepted
         FROM drivers
         WHERE user_id = $1
         LIMIT 1`,
        [user.id],
      );
      driver = driverRes.rows[0] || null;
      if (
        driver &&
        ['suspended', 'rejected', 'blocked'].includes(String(driver.partner_status || '').toLowerCase())
      ) {
        throw new ForbiddenException({
          code: 'ACCOUNT_BLOCKED',
          message: 'Your driver account is suspended or rejected. Contact Zoopp Operations.',
        });
      }
      const driverKycDone =
        driver &&
        driver.kyc_status &&
        !['pending', 'not_submitted'].includes(String(driver.kyc_status).toLowerCase());

      // Check remaining onboarding tables for exact step-by-step resume
      const [fleetLinkRes, vehicleRes, bankRes, bgRes, reviewsRes] =
        await Promise.all([
          this.db
            .query(
              `SELECT 1 FROM fleet_driver_links WHERE driver_user_id = $1 LIMIT 1`,
              [user.id],
            )
            .catch(() => ({ rows: [] })),
          driver?.assigned_vehicle_id
            ? this.db
                .query(
                  `SELECT id, reefer_make FROM vehicles WHERE id = $1 LIMIT 1`,
                  [driver.assigned_vehicle_id],
                )
                .catch(() => ({ rows: [] }))
            : this.db
                .query(
                  `SELECT id, reefer_make FROM vehicles WHERE owner_user_id = $1 ORDER BY created_at DESC LIMIT 1`,
                  [user.id],
                )
                .catch(() => ({ rows: [] })),
          this.db
            .query(
              `SELECT 1 FROM driver_bank_accounts WHERE user_id = $1 LIMIT 1`,
              [user.id],
            )
            .catch(() => ({ rows: [] })),
          this.db
            .query(
              `SELECT 1 FROM driver_background_verifications WHERE user_id = $1 LIMIT 1`,
              [user.id],
            )
            .catch(() => ({ rows: [] })),
          this.db
            .query(
              `SELECT section, verification_status FROM driver_onboarding_reviews WHERE user_id = $1`,
              [user.id],
            )
            .catch(() => ({ rows: [] })),
        ]);

      const partnerRoleUpper = String(driver?.partner_role || '').toUpperCase();
      const isEmployedDriver = partnerRoleUpper === 'DRIVER';
      const vehicleRow = vehicleRes.rows[0] || null;
      const hasVehicle = Boolean(driver?.assigned_vehicle_id || vehicleRow);
      const hasHygieneReefer =
        isEmployedDriver ||
        Boolean(vehicleRow?.reefer_make) ||
        reviewsRes.rows.some((r: any) => r.section === 'hygieneReefer');
      const hasBank = isEmployedDriver || bankRes.rows.length > 0;
      const hasBackground = bgRes.rows.length > 0;
      const hasFleetLink = !isEmployedDriver || fleetLinkRes.rows.length > 0;
      const isPartnerActive = ['active', 'approved'].includes(
        String(driver?.partner_status || '').toLowerCase(),
      );

      isProfileComplete = Boolean(
        driver &&
          driver.partner_role &&
          driverKycDone &&
          (isEmployedDriver || (hasVehicle && hasHygieneReefer)) &&
          hasBank &&
          hasBackground &&
          isPartnerActive,
      );

      if (isNewUser || !driver || !driver.partner_role) {
        onboardingStep = 'ROLE_SELECTION';
        nextStep = 'ROLE_SELECTION';
        nextScreen = 'roleSelection';
      } else if (!hasFleetLink) {
        onboardingStep = 'LINK_FLEET';
        nextStep = 'LINK_FLEET';
        nextScreen = 'linkFleet';
      } else if (!driverKycDone) {
        onboardingStep = 'PERSONAL_KYC';
        nextStep = 'PERSONAL_KYC';
        nextScreen = 'kycSetup';
      } else if (!isEmployedDriver && !hasVehicle) {
        onboardingStep = 'VEHICLE_KYC';
        nextStep = 'VEHICLE_KYC';
        nextScreen = 'vehicleSetup';
      } else if (!isEmployedDriver && !hasHygieneReefer) {
        onboardingStep = 'HYGIENE_REEFER_KYC';
        nextStep = 'HYGIENE_REEFER_KYC';
        nextScreen = 'hygieneSetup';
      } else if (!hasBank) {
        onboardingStep = 'BANK_PAYOUT_VERIFICATION';
        nextStep = 'BANK_PAYOUT_VERIFICATION';
        nextScreen = 'bankSetup';
      } else if (!hasBackground) {
        onboardingStep = 'BACKGROUND_CHECK';
        nextStep = 'BACKGROUND_CHECK';
        nextScreen = 'backgroundSetup';
      } else if (!isPartnerActive) {
        onboardingStep = 'APPLICATION_REVIEW';
        nextStep = 'APPLICATION_REVIEW';
        nextScreen = 'reviewWait';
      } else {
        onboardingStep = 'ACTIVE';
        nextStep = 'HOME';
        nextScreen = 'home';
      }
    } else {
      const profileRes = await this.db.query(
        `SELECT id, is_profile_complete, gstin_status, fssai_status, company_name
         FROM customer_profiles
         WHERE user_id = $1`,
        [user.id],
      );

      profile = profileRes.rows[0] || null;
      isProfileComplete = profile ? Boolean(profile.is_profile_complete) : false;

      if (isNewUser || !profile) {
        nextStep = 'COMPANY_INFO';
        nextScreen = 'profileSetup';
      } else if (!isProfileComplete) {
        nextStep = 'PROFILE_COMPLETION';
        nextScreen = 'profileSetup';
      } else if (!hasConsent) {
        nextStep = 'PRIVACY_CONSENT';
        nextScreen = 'consentSetup';
      }
      onboardingStep = nextStep;
    }

    const jwtSecret = process.env.JWT_SECRET || 'zoop-jwt-super-secret-key-2026';
    const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || 'zoop-jwt-refresh-secret-2026';
    const expiresIn = 86400; // 24h

    const accessToken = jwt.sign(
      {
        userId: user.id,
        mobileNumber: user.mobile_number,
        role: user.role,
        customerId: profile ? profile.id : null,
        driverId: driver ? driver.id : null,
        deviceId: deviceId || null,
        jti: crypto.randomUUID(),
      },
      jwtSecret,
      { expiresIn: '24h' },
    );

    const refreshToken = jwt.sign(
      {
        userId: user.id,
        deviceId: deviceId || null,
        jti: crypto.randomUUID(),
      },
      jwtRefreshSecret,
      { expiresIn: '30d' },
    );

    return {
      accessToken,
      refreshToken,
      expiresIn,
      isNewUser,
      user: {
        id: user.id,
        mobileNumber: user.mobile_number,
        role: user.role,
        status: user.is_active ? 'active' : 'inactive',
        isNewUser,
        isPhoneVerified: true,
        isProfileComplete,
        hasConsent,
        customerId: profile ? profile.id : null,
        driverId: driver ? driver.id : null,
        companyName: profile ? profile.company_name : null,
        onboardingStep,
        nextStep,
        nextScreen,
      },
    };
  }

  async refreshToken(token: string, deviceId?: string) {
    const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || 'zoop-jwt-refresh-secret-2026';
    const jwtSecret = process.env.JWT_SECRET || 'zoop-jwt-super-secret-key-2026';

    const oldRefreshHash = this.hashToken(token);
    const revokedCheck = await this.db.query(
      `SELECT 1 FROM revoked_tokens WHERE token_hash = $1 LIMIT 1`,
      [oldRefreshHash],
    );
    if (revokedCheck.rows.length > 0) {
      throw new UnauthorizedException({
        code: 'TOKEN_REVOKED',
        message: 'Refresh token has been revoked. Please log in again.',
      });
    }

    try {
      const decoded: any = jwt.verify(token, jwtRefreshSecret);
      const userRes = await this.db.query(
        `SELECT id, mobile_number, role, is_active FROM users WHERE id = $1`,
        [decoded.userId],
      );

      if (userRes.rows.length === 0) {
        throw new UnauthorizedException({
          code: 'INVALID_REFRESH_TOKEN',
          message: 'Session expired. Please log in again with mobile OTP.',
        });
      }

      const user = userRes.rows[0];
      if (!user.is_active) {
        throw new ForbiddenException({
          code: 'ACCOUNT_BLOCKED',
          message: 'Your account has been suspended or deactivated.',
        });
      }

      const profileRes = await this.db.query(
        `SELECT id FROM customer_profiles WHERE user_id = $1`,
        [user.id],
      );
      const customerId = profileRes.rows[0] ? profileRes.rows[0].id : null;

      let driverId: string | null = null;
      if (user.role === 'driver') {
        const dRes = await this.db.query(
          `SELECT id, partner_status FROM drivers WHERE user_id = $1 LIMIT 1`,
          [user.id],
        );
        const drv = dRes.rows[0];
        if (drv && ['suspended', 'rejected', 'blocked'].includes(String(drv.partner_status || '').toLowerCase())) {
          throw new ForbiddenException({
            code: 'ACCOUNT_BLOCKED',
            message: 'Your driver account is suspended or rejected.',
          });
        }
        driverId = drv ? drv.id : null;
      }

      const effectiveDeviceId = deviceId || decoded.deviceId || null;

      // Rotate: revoke old refresh token
      const oldExp = decoded.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 30 * 86400000);
      await this.db.query(
        `INSERT INTO revoked_tokens (token_hash, user_id, device_id, expires_at)
         VALUES ($1, $2::uuid, $3, $4)
         ON CONFLICT (token_hash) DO NOTHING`,
        [oldRefreshHash, user.id, effectiveDeviceId, oldExp],
      );

      const accessToken = jwt.sign(
        {
          userId: user.id,
          mobileNumber: user.mobile_number,
          role: user.role,
          customerId,
          driverId,
          deviceId: effectiveDeviceId,
          jti: crypto.randomUUID(),
        },
        jwtSecret,
        { expiresIn: '24h' },
      );

      const newRefreshToken = jwt.sign(
        {
          userId: user.id,
          deviceId: effectiveDeviceId,
          jti: crypto.randomUUID(),
        },
        jwtRefreshSecret,
        { expiresIn: '30d' },
      );

      return {
        accessToken,
        refreshToken: newRefreshToken,
        expiresIn: 86400,
      };
    } catch (err) {
      if (err instanceof UnauthorizedException || err instanceof ForbiddenException) throw err;
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid or expired refresh token. Please log in again.',
      });
    }
  }

  async logout(
    accessToken?: string,
    refreshToken?: string,
    userId?: string,
    deviceId?: string,
    role?: string,
  ) {
    if (role === 'driver' && userId) {
      const activeTrip = await this.db.query(
        `SELECT b.id
         FROM bookings b
         JOIN drivers d ON d.id = b.assigned_driver_id
         WHERE d.user_id = $1 AND b.status IN ('pre_cooling', 'at_pickup', 'loading', 'in_transit', 'at_checkpoint', 'at_delivery')
         LIMIT 1`,
        [userId],
      );
      if (activeTrip.rows.length > 0) {
        throw new ConflictException({
          code: 'ACTIVE_TRIP_IN_PROGRESS',
          message: 'Complete your active trip before logging out.',
        });
      }
      await this.db.query(
        `UPDATE drivers SET duty_status = 'OFFLINE', updated_at = NOW() WHERE user_id = $1`,
        [userId],
      ).catch(() => {});
    }

    const nowPlus30d = new Date(Date.now() + 30 * 86400000);
    if (accessToken) {
      const accessHash = this.hashToken(accessToken);
      await this.db.query(
        `INSERT INTO revoked_tokens (token_hash, user_id, device_id, expires_at)
         VALUES ($1, $2::uuid, $3, $4)
         ON CONFLICT (token_hash) DO NOTHING`,
        [accessHash, userId || null, deviceId || null, nowPlus30d],
      );
    }
    if (refreshToken) {
      const refreshHash = this.hashToken(refreshToken);
      await this.db.query(
        `INSERT INTO revoked_tokens (token_hash, user_id, device_id, expires_at)
         VALUES ($1, $2::uuid, $3, $4)
         ON CONFLICT (token_hash) DO NOTHING`,
        [refreshHash, userId || null, deviceId || null, nowPlus30d],
      );
    }
  }

  async registerDevice(
    userId: string,
    role: string,
    dto: { deviceId: string; deviceType?: string; appVersion?: string; fcmToken?: string },
  ) {
    await this.db.query(
      `INSERT INTO user_devices (user_id, role, device_id, device_type, app_version, fcm_token, updated_at)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (user_id, device_id)
       DO UPDATE SET
         device_type = COALESCE(EXCLUDED.device_type, user_devices.device_type),
         app_version = COALESCE(EXCLUDED.app_version, user_devices.app_version),
         fcm_token = COALESCE(EXCLUDED.fcm_token, user_devices.fcm_token),
         updated_at = NOW()`,
      [userId, role || 'customer', dto.deviceId, dto.deviceType || null, dto.appVersion || null, dto.fcmToken || null],
    );
    return { registered: true, deviceId: dto.deviceId };
  }

  async deleteAccount(userId: string, role: string, accessToken?: string) {
    if (role === 'driver') {
      const activeTrip = await this.db.query(
        `SELECT b.id
         FROM bookings b
         JOIN drivers d ON d.id = b.assigned_driver_id
         WHERE d.user_id = $1 AND b.status IN ('assigned', 'pre_cooling', 'at_pickup', 'loading', 'in_transit', 'at_checkpoint', 'at_delivery')
         LIMIT 1`,
        [userId],
      );
      if (activeTrip.rows.length > 0) {
        throw new ConflictException({
          code: 'ACTIVE_TRIP_IN_PROGRESS',
          message: 'Complete all assigned or active trips before deleting your account.',
        });
      }
      await this.db.query(
        `UPDATE drivers SET is_active = FALSE, duty_status = 'OFFLINE', updated_at = NOW() WHERE user_id = $1`,
        [userId],
      ).catch(() => {});
    }

    await this.db.query(
      `UPDATE users SET is_active = FALSE WHERE id = $1`,
      [userId],
    );
    if (accessToken) {
      await this.logout(accessToken, undefined, userId, undefined, undefined).catch(() => {});
    }
    return { deleted: true };
  }
}
