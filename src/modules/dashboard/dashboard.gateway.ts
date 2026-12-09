import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
} from '@nestjs/websockets';
import { OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import { DatabaseService } from '../../database/database.service';

@WebSocketGateway({
  namespace: '/dashboard',
  cors: { origin: '*' },
})
export class DashboardGateway
  implements OnGatewayConnection, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(DashboardGateway.name);
  private pgListener: Client | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private destroyed = false;

  constructor(private readonly db: DatabaseService) {}

  async onModuleInit() {
    await this.startPgListener();
  }

  async onModuleDestroy() {
    this.destroyed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pgListener) {
      await this.pgListener.end().catch(() => {});
      this.pgListener = null;
    }
  }

  private async startPgListener() {
    if (this.destroyed) return;
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) return;

    try {
      const client = new Client({
        connectionString,
        ssl: connectionString.includes('localhost')
          ? false
          : { rejectUnauthorized: false },
      });

      client.on('notification', (msg) => {
        if (msg.channel !== 'dashboard_update' || !msg.payload) return;
        try {
          const payload = JSON.parse(msg.payload);
          if (payload?.customerId && this.server) {
            this.server
              .to(`customer:${payload.customerId}`)
              .emit('dashboard:update', payload);
          }
        } catch {
          // Ignore malformed payload
        }
      });

      client.on('error', () => {
        this.scheduleReconnect();
      });

      client.on('end', () => {
        this.scheduleReconnect();
      });

      await client.connect();
      await client.query('LISTEN dashboard_update');
      this.pgListener = client;
      this.logger.log('Listening on PostgreSQL dashboard_update channel');
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.destroyed || this.reconnectTimer) return;
    if (this.pgListener) {
      this.pgListener.removeAllListeners();
      this.pgListener.end().catch(() => {});
      this.pgListener = null;
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.startPgListener();
    }, 5000);
  }

  async handleConnection(client: Socket) {
    const raw =
      client.handshake.auth?.token ||
      client.handshake.headers?.authorization ||
      '';
    const token = String(raw).replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      client.disconnect(true);
      return;
    }
    try {
      const secret = process.env.JWT_SECRET || 'dev-secret';
      const payload: any = jwt.verify(token, secret);
      const userId = payload?.sub || payload?.userId || payload?.id;
      if (!userId) {
        client.disconnect(true);
        return;
      }

      const cp = await this.db.query(
        `SELECT id FROM customer_profiles WHERE user_id::text = $1 LIMIT 1`,
        [String(userId)],
      );
      const customerId = cp.rows[0]?.id;
      if (customerId) {
        client.join(`customer:${customerId}`);
      }
      client.join(`user:${userId}`);
    } catch {
      client.disconnect(true);
    }
  }
}
