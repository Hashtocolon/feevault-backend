import {
  Controller,
  Get,
  Header,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { QuotesService } from './quotes.service';
import { BookingCreateService } from './booking-create.service';
import { PhonePeService } from './phonepe.service';
import { GenerateQuoteDto } from './dto/quote.dto';
import { CreateBookingDto } from './dto/create-booking.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller()
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly quotesService: QuotesService,
    private readonly bookingCreateService: BookingCreateService,
    private readonly phonePeService: PhonePeService,
  ) {}

  @Post('quotes/generate')
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  generateQuote(@CurrentUser('userId') userId: string, @Body() dto: GenerateQuoteDto) {
    return this.quotesService.generate(userId, dto);
  }

  @Post('bookings/create')
  @UseGuards(JwtAuthGuard)
  @HttpCode(201)
  createBooking(@CurrentUser('userId') userId: string, @Body() dto: CreateBookingDto) {
    return this.bookingCreateService.create(userId, dto);
  }

  @Post('bookings/:bookingId/payment/retry')
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  retryPayment(
    @CurrentUser('userId') userId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.bookingCreateService.retryPayment(userId, bookingId);
  }

  @Post('bookings/payment/callback')
  @HttpCode(200)
  async phonePeCallback(@Body() body: { response?: string }) {
    let merchantTransactionId = '';
    if (body?.response) {
      try {
        const decoded = JSON.parse(Buffer.from(body.response, 'base64').toString('utf8'));
        merchantTransactionId = decoded?.data?.merchantTransactionId || '';
      } catch {
        // ignore malformed base64
      }
    }
    if (!merchantTransactionId) {
      return { success: false, message: 'Missing merchantTransactionId' };
    }
    const result = await this.phonePeService.syncPaymentStatus(merchantTransactionId);
    return { success: true, ...result };
  }

  @Get('bookings/payment/status/:merchantTransactionId')
  @UseGuards(JwtAuthGuard)
  async getPhonePePaymentStatus(@Param('merchantTransactionId') merchantTransactionId: string) {
    const r = await this.phonePeService.syncPaymentStatus(merchantTransactionId);
    return { success: true, paymentStatus: r.paymentStatus, bookingRef: r.bookingRef };
  }

  @Get('bookings/payment/return/:merchantTransactionId')
  @Header('Content-Type', 'text/html')
  async paymentReturn(@Param('merchantTransactionId') id: string) {
    const r = await this.phonePeService.syncPaymentStatus(id);
    const statusText = r.paymentStatus === 'paid' ? 'Payment Successful!' : 'Payment Received';
    return `<html><body style="font-family:sans-serif;text-align:center;padding:40px">
      <h2>${statusText}</h2>
      <p>Booking ${r.bookingRef || ''} is ${r.paymentStatus}. Returning to the Zoop app...</p>
      <script>setTimeout(function(){ window.location.href = 'coldroute://payment?status=${r.paymentStatus}&bookingRef=${r.bookingRef || ''}'; }, 800);</script>
      <a href="coldroute://payment?status=${r.paymentStatus}&bookingRef=${r.bookingRef || ''}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#5F259F;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Return to App</a>
    </body></html>`;
  }

  @Get('bookings/active')
  @UseGuards(JwtAuthGuard)
  async getActiveBookings(@CurrentUser('userId') userId: string) {
    const data = await this.bookingsService.getActiveBookings(userId);
    return {
      success: true,
      data,
    };
  }

  // PUBLIC CONSIGNEE PORTAL (NO AUTH REQUIRED)
  @Get('consignee/portal')
  async getConsigneePortal(@Query('token') token: string) {
    const data = await this.bookingsService.getConsigneePortal(token);
    return data;
  }

  @Post('consignee/portal/verify-otp')
  @HttpCode(HttpStatus.OK)
  async verifyConsigneeOtp(
    @Query('token') token: string,
    @Body('otp') otp: string,
  ) {
    const data = await this.bookingsService.verifyConsigneeOtp(token, otp);
    return {
      success: true,
      ...data,
    };
  }
}

