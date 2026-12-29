import { Module, forwardRef } from '@nestjs/common';
import { DedicatedController } from './dedicated.controller';
import { DedicatedService } from './dedicated.service';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [forwardRef(() => BookingsModule)],
  controllers: [DedicatedController],
  providers: [DedicatedService],
  exports: [DedicatedService],
})
export class DedicatedModule {}
