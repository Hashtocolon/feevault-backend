import { Module, forwardRef } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import {
  DispatchController,
  TripAnalyticsController,
} from './dispatch.controller';
import { DispatchService } from './dispatch.service';

@Module({
  imports: [forwardRef(() => BookingsModule)],
  controllers: [
    DispatchController,
    TripAnalyticsController,
  ],
  providers: [DispatchService],
  exports: [DispatchService],
})
export class DispatchModule { }