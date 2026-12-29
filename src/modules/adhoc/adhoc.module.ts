import { Module, forwardRef } from '@nestjs/common';
import { AdhocController } from './adhoc.controller';
import { AdhocService } from './adhoc.service';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [forwardRef(() => BookingsModule)],
  controllers: [AdhocController],
  providers: [AdhocService],
  exports: [AdhocService],
})
export class AdhocModule {}
