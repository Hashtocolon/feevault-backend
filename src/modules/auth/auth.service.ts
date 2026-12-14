import {
  Injectable,
  OnModuleInit,
  BadRequestException,
  UnauthorizedException,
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

    return {
      status: 'otp_sent',
      otpSessionId,
      mobileNumber,
      maskedDestination,
      channel: channel || 'sms',
      expiresInSeconds,
      resendAvailableInSeconds: 56,
      devOtp: otp,
      otp,
    };
  }

  async verifyOtp(
    rawMobile: string,
    otpCode: string,
    role = 'customer',
    otpSessionId?: string,
    deviceId?: string,
  ) {
    const mobileNumber = this.normalizeMobile(rawMobile);
    const otpHash = this.hashToken(otpCode);

    const isUuid =
      otpSessionId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(otpSessionId);

    const otpRecord = isUuid
      ? await this.db.query(
          `SELECT * FROM auth_otps
           WHERE id = $1::uuid
             AND mobile_number = $2
             AND otp_hash = $3
             AND expires_at > NOW()
             AND verified_at IS NULL
           LIMIT 1`,
          [otpSessionId, mobileNumber, otpHash],
        )
      : await this.db.query(
          `SELECT * FROM auth_otps
           WHERE mobile_number = $1
             AND otp_hash = $2
             AND expires_at > NOW()
             AND verified_at IS NULL
           ORDER BY created_at DESC
           LIMIT 1`,
          [mobileNumber, otpHash],
        );

    if (otpRecord.rows.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_OTP',
        message: 'Invalid or expired OTP',
      });
    }

    await this.db.query(
      `UPDATE auth_otps SET verified_at = NOW() WHERE id = $1`,
      [otpRecord.rows[0].id],
    );

    let userRes = await this.db.query(
      `SELECT * FROM users WHERE mobile_number = $1`,
      [mobileNumber],
    );

    let user = userRes.rows[0];
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const insertRes = await this.db.query(
        `INSERT INTO users (mobile_number, role, is_active)
         VALUES ($1, $2, TRUE)
         RETURNING *`,
        [mobileNumber, role],
      );
      user = insertRes.rows[0];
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
      const driverKycDone =
        driver &&
        driver.kyc_status &&
        !['pending', 'not_submitted'].includes(String(driver.kyc_status).toLowerCase());
      isProfileComplete = Boolean(driver && driver.partner_role && driverKycDone);

      if (isNewUser || !driver || !driver.partner_role) {
        onboardingStep = 'ROLE_SELECTION';
        nextStep = 'ROLE_SELECTION';
        nextScreen = 'roleSelection';
      } else if (!driverKycDone) {
        onboardingStep = 'KYC_UPLOAD';
        nextStep = 'KYC_UPLOAD';
        nextScreen = 'kycSetup';
      } else if (!driver.terms_accepted && !hasConsent) {
        onboardingStep = 'PRIVACY_CONSENT';
        nextStep = 'PRIVACY_CONSENT';
        nextScreen = 'consentSetup';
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
      user: {
        id: user.id,
        mobileNumber: user.mobile_number,
        role: user.role,
        status: user.is_active ? 'active' : 'inactive',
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
        code: 'SESSION_EXPIRED',
        message: 'Session expired. Please log in again with mobile OTP.',
      });
    }

    try {
      const decoded: any = jwt.verify(token, jwtRefreshSecret);
      const userRes = await this.db.query(
        `SELECT id, mobile_number, role FROM users WHERE id = $1 AND is_active = TRUE`,
        [decoded.userId],
      );

      if (userRes.rows.length === 0) {
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message: 'Session expired. Please log in again with mobile OTP.',
        });
      }

      const user = userRes.rows[0];
      const profileRes = await this.db.query(
        `SELECT id FROM customer_profiles WHERE user_id = $1`,
        [user.id],
      );
      const customerId = profileRes.rows[0] ? profileRes.rows[0].id : null;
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
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Session expired. Please log in again with mobile OTP.',
      });
    }
  }

  async logout(
    accessToken?: string,
    refreshToken?: string,
    userId?: string,
    deviceId?: string,
  ) {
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
}
