import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdhocService } from './adhoc.service';

@Controller()
export class AdhocController {
  constructor(private readonly adhocService: AdhocService) {}

  @UseGuards(JwtAuthGuard)
  @Post('adhoc/requests')
  createRequest(@CurrentUser('id') userId: string, @Body() body: any) {
    return this.adhocService.createRequest(userId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('adhoc/requests')
  listCustomerRequests(@CurrentUser('id') userId: string) {
    return this.adhocService.listCustomerRequests(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('adhoc/requests/:id')
  getRequestDetail(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.adhocService.getRequestDetail(userId, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('adhoc/requests/:id/quotes')
  submitQuote(@Param('id') id: string, @Body() body: any) {
    return this.adhocService.submitQuote(id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Post('adhoc/requests/:id/pay')
  initiatePayment(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.adhocService.initiatePayment(userId, id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('adhoc/requests/:id/payment-status/:txnId')
  verifyPayment(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Param('txnId') txnId: string,
  ) {
    return this.adhocService.verifyPaymentAndConfirm(userId, id, txnId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('admin/adhoc/requests')
  adminListRequests() {
    return this.adhocService.adminListRequests();
  }

  @UseGuards(JwtAuthGuard)
  @Patch('admin/adhoc/requests/:id/select-quote')
  adminSelectBestQuote(
    @Param('id') id: string,
    @Body() body: { quoteId: string },
  ) {
    return this.adhocService.adminSelectBestQuote(id, body.quoteId);
  }
}
