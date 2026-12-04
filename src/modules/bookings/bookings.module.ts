import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { MasterModule } from '../master/master.module';
import { CargoModule } from '../cargo/cargo.module';
import { ComplianceModule } from '../compliance/compliance.module';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { QuotesService } from './quotes.service';
import { BookingCreateService } from './booking-create.service';

@Module({
  imports: [DatabaseModule, MasterModule, CargoModule, ComplianceModule],
  controllers: [BookingsController],
  providers: [BookingsService, QuotesService, BookingCreateService],
  exports: [BookingsService, QuotesService, BookingCreateService],
})
export class BookingsModule {}

