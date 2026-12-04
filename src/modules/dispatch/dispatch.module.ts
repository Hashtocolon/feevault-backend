import { Module, forwardRef } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import {
  DispatchController,
  TripAnalyticsController,
} from './dispatch.controller';
import { DispatchService } from './dispatch.service';
import { TripChatGateway } from './trip-chat.gateway';

@Module({
  imports: [forwardRef(() => BookingsModule)],
  controllers: [
    DispatchController,
    TripAnalyticsController,
  ],
  providers: [DispatchService, TripChatGateway],
  exports: [DispatchService, TripChatGateway],
})
export class DispatchModule { }