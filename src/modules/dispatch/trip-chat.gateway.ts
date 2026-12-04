import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import * as jwt from 'jsonwebtoken';
import { DatabaseService } from '../../database/database.service';

@WebSocketGateway({
  namespace: '/trip-chat',
  cors: { origin: '*' },
})
export class TripChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(private readonly db: DatabaseService) {}

  handleConnection(client: Socket) {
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
      client.data.userId = payload?.sub || payload?.userId || payload?.id;
      if (!client.data.userId) client.disconnect(true);
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('joinTrip')
  async handleJoinTrip(
    @MessageBody() data: { bookingId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const userId = client.data?.userId;
    if (!userId || !data?.bookingId) {
      return { joined: false };
    }
    const res = await this.db.query(
      `SELECT b.id
       FROM bookings b
       LEFT JOIN customer_profiles cp ON cp.id = b.customer_id
       LEFT JOIN drivers d ON d.id = b.assigned_driver_id
       WHERE b.id::text = $1 AND (cp.user_id::text = $2 OR d.user_id::text = $2)
       LIMIT 1`,
      [data.bookingId, userId],
    );
    if (!res.rows.length) {
      return { joined: false, error: 'Forbidden' };
    }
    client.join(`trip:${data.bookingId}`);
    return { joined: true, room: `trip:${data.bookingId}` };
  }

  emitMessage(bookingId: string, message: Record<string, any>) {
    if (this.server) {
      this.server.to(`trip:${bookingId}`).emit('newMessage', message);
    }
  }
}
