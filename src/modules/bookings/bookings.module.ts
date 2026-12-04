import { Module, forwardRef } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { MasterModule } from '../master/master.module';
import { CargoModule } from '../cargo/cargo.module';
import { ComplianceModule } from '../compliance/compliance.module';
import { DispatchModule } from '../dispatch/dispatch.module';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { QuotesService } from './quotes.service';
import { BookingCreateService } from './booking-create.service';
import { PhonePeService } from './phonepe.service';

@Module({
  imports: [DatabaseModule, MasterModule, CargoModule, ComplianceModule, forwardRef(() => DispatchModule)],
  controllers: [BookingsController],
  providers: [BookingsService, QuotesService, BookingCreateService, PhonePeService],
  exports: [BookingsService, QuotesService, BookingCreateService, PhonePeService],
})
export class BookingsModule {}

