import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { DedicatedService } from './dedicated.service';

@Controller()
export class DedicatedController {
  constructor(private readonly dedicatedService: DedicatedService) {}

  @UseGuards(JwtAuthGuard)
  @Get('dedicated/rate-card')
  getRateCard(
    @Query('vehicleClassId') vehicleClassId?: string,
    @Query('contractDuration') contractDuration?: string,
  ) {
    return this.dedicatedService.getRateCard(vehicleClassId, contractDuration);
  }

  @UseGuards(JwtAuthGuard)
  @Post('dedicated/contracts')
  createContract(@CurrentUser('id') userId: string, @Body() body: any) {
    return this.dedicatedService.createContract(userId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dedicated/contracts')
  listContracts(@CurrentUser('id') userId: string) {
    return this.dedicatedService.listContracts(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('dedicated/duty-logs')
  logDailyDuty(@CurrentUser('id') userId: string, @Body() body: any) {
    return this.dedicatedService.logDailyDuty(userId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dedicated/contracts/:contractId/duty-logs')
  listDutyLogs(@Param('contractId') contractId: string) {
    return this.dedicatedService.listDutyLogs(contractId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('dedicated/fastag/sync')
  syncFastagTolls(@Body() body: any) {
    return this.dedicatedService.syncFastagTolls(body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dedicated/contracts/:contractId/fastag-tolls')
  listFastagTolls(@Param('contractId') contractId: string) {
    return this.dedicatedService.listFastagTolls(contractId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('dedicated/mis/generate')
  generateMonthlyMis(@Body() body: any) {
    return this.dedicatedService.generateMonthlyMis(body);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('dedicated/mis/:misId/approve')
  approveMis(@Param('misId') misId: string, @Body() body: any) {
    return this.dedicatedService.approveMis(misId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Post('dedicated/mis/:misId/pay')
  initiateMisPayment(
    @CurrentUser('id') userId: string,
    @Param('misId') misId: string,
  ) {
    return this.dedicatedService.initiateMisPayment(userId, misId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dedicated/mis/:misId/payment-status/:txnId')
  getMisPaymentStatus(
    @CurrentUser('id') userId: string,
    @Param('misId') misId: string,
    @Param('txnId') txnId: string,
  ) {
    return this.dedicatedService.getMisPaymentStatus(userId, misId, txnId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dedicated/mis')
  listMisInvoices(@CurrentUser('id') userId: string) {
    return this.dedicatedService.listMisInvoices(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dedicated/mis/:misId/bill-html')
  getMisBillHtml(
    @CurrentUser('id') userId: string,
    @Param('misId') misId: string,
  ) {
    return this.dedicatedService.getMisBillHtml(userId, misId);
  }

  @Get('dedicated/mis/:misId/bill-pdf')
  async downloadMisBillPdf(
    @Param('misId') misId: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.dedicatedService.generateMisPdfBuffer(misId, exp, sig);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
  }

  @UseGuards(JwtAuthGuard)
  @Get('admin/dedicated/contracts')
  adminListContracts() {
    return this.dedicatedService.adminListContracts();
  }

  @UseGuards(JwtAuthGuard)
  @Patch('admin/dedicated/contracts/:contractId/assign')
  adminAssignContract(
    @Param('contractId') contractId: string,
    @Body() body: { assignedVehicleId: string; assignedDriverId?: string },
  ) {
    return this.dedicatedService.adminAssignContract(contractId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('admin/dedicated/mis')
  adminListMisInvoices() {
    return this.dedicatedService.adminListMisInvoices();
  }

  @UseGuards(JwtAuthGuard)
  @Post('finance/diesel-advances')
  requestDieselAdvance(@CurrentUser('id') userId: string, @Body() body: any) {
    return this.dedicatedService.requestDieselAdvance(userId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('finance/diesel-advances')
  listDieselAdvances(@CurrentUser('id') userId: string) {
    return this.dedicatedService.listDieselAdvances(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('admin/diesel-advances/:advanceId')
  updateDieselAdvanceStatus(
    @Param('advanceId') advanceId: string,
    @Body() body: any,
  ) {
    return this.dedicatedService.updateDieselAdvanceStatus(advanceId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Post('tracking/one-time')
  createOneTimeTrackingLink(@Body('bookingId') bookingId: string) {
    return this.dedicatedService.createOneTimeTrackingLink(bookingId);
  }

  @Get('tracking/one-time/:token')
  openOneTimeTrackingLink(@Param('token') token: string) {
    return this.dedicatedService.handleOneTimeTrackingLink(token, 'open');
  }

  @Post('tracking/one-time/:token/close')
  closeOneTimeTrackingLink(@Param('token') token: string) {
    return this.dedicatedService.handleOneTimeTrackingLink(token, 'close');
  }
}
