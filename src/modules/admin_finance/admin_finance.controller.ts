import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { AdminJwtAuthGuard } from '../admin_auth/admin-jwt-auth.guard';

import { AdminFinanceService } from './admin_finance.service';

import { CreatePayoutBatchDto } from './dto/create-payout-batch.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';

@Controller('admin/finance')
@UseGuards(AdminJwtAuthGuard)
export class AdminFinanceController {
  constructor(
    private readonly financeService: AdminFinanceService,
  ) {}

  // API 5.0 - Customer booking payments
  @Get('customer-payments')
  getCustomerPayments(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.financeService.getCustomerPayments(page, limit);
  }

  @Post('customer-payments/:bookingId/approve-refund')
  approveCustomerRefund(@Param('bookingId') bookingId: string) {
    return this.financeService.approveCustomerRefund(bookingId);
  }

  // API 5.1
  @Get('settlements')
  getSettlements() {
    return this.financeService.getSettlements();
  }

  @Get('summary-pdf')
  async downloadFinanceLedgerPdf(@Res() res: Response) {
    const pdf = await this.financeService.generateSettlementPdf();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="zoopp-finance-ledger.pdf"',
    );
    return res.send(pdf);
  }

  @Get('settlements/:tripId/pdf')
  async downloadTripSettlementPdf(
    @Param('tripId') tripId: string,
    @Res() res: Response,
  ) {
    const pdf = await this.financeService.generateSettlementPdf(tripId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="settlement-${tripId}.pdf"`,
    );
    return res.send(pdf);
  }

  // API 5.2
  @Post('payout-batches')
  createPayoutBatch(
    @Body() dto: CreatePayoutBatchDto,
    @Req() req: any,
  ) {
    return this.financeService.createPayoutBatch(
      dto,
      req.admin.id,
    );
  }

  // API 5.3
  @Get('expenses')
  getExpenses() {
    return this.financeService.getExpenses();
  }

  // API 5.4
  @Patch('expenses/:expenseId')
  updateExpense(
    @Param('expenseId') expenseId: string,
    @Body() dto: UpdateExpenseDto,
    @Req() req: any,
  ) {
    return this.financeService.updateExpense(
      expenseId,
      dto,
      req.admin.id,
    );
  }
}