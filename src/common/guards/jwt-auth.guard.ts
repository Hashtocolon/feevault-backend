import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Access token missing or invalid format',
      });
    }

    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET || 'zoop-jwt-super-secret-key-2026';

    let decoded: any;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err: any) {
      if (err.name === 'TokenExpiredError') {
        throw new UnauthorizedException({
          code: 'TOKEN_EXPIRED',
          message: 'Access token has expired',
        });
      }
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Invalid access token',
      });
    }

    // Check if access token was revoked via /auth/logout
    try {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const revoked = await this.db.query(
        `SELECT 1 FROM revoked_tokens WHERE token_hash = $1 LIMIT 1`,
        [tokenHash],
      );
      if (revoked.rows.length > 0) {
        throw new UnauthorizedException({
          code: 'SESSION_REVOKED',
          message: 'Session has been logged out. Please log in again.',
        });
      }
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      // Ignore if revoked_tokens table isn't created yet
    }

    request.user = decoded;
    return true;
  }
}
