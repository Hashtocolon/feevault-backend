import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/trip-chat',
  cors: { origin: '*' },
})
export class TripChatGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage('joinTrip')
  handleJoinTrip(
    @MessageBody() data: { bookingId: string },
    @ConnectedSocket() client: Socket,
  ) {
    if (data?.bookingId) {
      client.join(`trip:${data.bookingId}`);
      return { joined: true, room: `trip:${data.bookingId}` };
    }
    return { joined: false };
  }

  emitMessage(bookingId: string, message: Record<string, any>) {
    if (this.server) {
      this.server.to(`trip:${bookingId}`).emit('newMessage', message);
    }
  }
}
