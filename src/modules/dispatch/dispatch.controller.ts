import {
  Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards,
} from '@nestjs/common';
import { DispatchService } from './dispatch.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CancelBookingDto, EscalateOpsDto } from './dto/dispatch.dto';

@Controller('bookings')
@UseGuards(JwtAuthGuard)
export class DispatchController {
  constructor(private readonly dispatchService: DispatchService) {}

  @Get(':bookingId/dispatch-status')
  getDispatchStatus(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.dispatchService.status(bookingId, userId);
  }

  @Post(':bookingId/cancel')
  @HttpCode(200)
  cancelBooking(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CancelBookingDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.dispatchService.cancel(bookingId, userId, dto.reason);
  }

  @Post(':bookingId/escalate-ops')
  @HttpCode(200)
  escalateOps(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: EscalateOpsDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.dispatchService.escalate(bookingId, userId, (dto as any).note ?? (dto as any).notes);
  }

  @Post(':bookingId/dispatch/retry')
  @HttpCode(200)
  retryDispatch(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.dispatchService.retryDispatch(bookingId, userId);
  }


  @UseGuards(JwtAuthGuard)
  @Get(':bookingId/confirmation')
  async getBookingConfirmation(
    @Param('bookingId') bookingId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.dispatchService.getBookingConfirmation(bookingId, userId);
  }
}

// SCREEN 16 - API 1: Temperature Analytics
@Controller('trips')
export class TripAnalyticsController {
  constructor(private readonly dispatchService: DispatchService) { }

  @UseGuards(JwtAuthGuard)
  @Get(':bookingId/analytics/temperature')
  async getTemperatureAnalytics(
    @Param('bookingId') bookingId: string,
    @CurrentUser('id') userId: string,
    @Query('resolution') resolution = '15min',
    @Query('includeHumidity') includeHumidity = 'false',
  ) {
    return this.dispatchService.getTemperatureAnalytics(
      bookingId,
      userId,
      resolution,
      includeHumidity,
    );
  }
}
