import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  UseGuards,
  Req,
  Res,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import { StatementsService } from './statements.service';
import { ExportStatementDto } from './dto/export-statement.dto';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('driver/statements')
export class StatementsController {
  constructor(
    private readonly statementsService: StatementsService,
  ) {}

  // API 36.1
  @Get()
  @UseGuards(JwtAuthGuard)
  async getMonthlyStatements(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Query('month') month: string,
    @Query('status') status = 'ALL',
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.statementsService.getMonthlyStatements(
      userId,
      role,
      month,
      status,
      Number(page),
      Number(limit),
    );
  }

  // API 36.2
  @Post('export')
  @UseGuards(JwtAuthGuard)
  async exportMonthlyStatement(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Body() dto: ExportStatementDto,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const proto =
      (request.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() ||
      request.protocol ||
      'https';
    const host = request.get('host');
    const baseUrl = host ? `${proto}://${host}` : undefined;

    const result =
      await this.statementsService.exportMonthlyStatement(
        userId,
        role,
        dto,
        baseUrl,
      );

    if (dto.format !== 'CSV') {
      return response.status(200).json(result);
    }

    const rows = result.data.settlements;

    const headers = [
      'Settlement ID',
      'Trip ID',
      'Completed Date',
      'Lane',
      'Gross Amount INR',
      'Deductions INR',
      'Net Amount INR',
      'Payout Status',
      'UTR Number',
      'Payout Date',
      'Voucher PDF URL',
    ];

    const escapeCsv = (value: unknown) => {
      const text = value === null || value === undefined
        ? ''
        : String(value);

      return `"${text.replace(/"/g, '""')}"`;
    };

    const csv = [
      headers.map(escapeCsv).join(','),
      ...rows.map((row) =>
        [
          row.settlementId,
          row.tripId,
          row.completedDate,
          row.lane,
          row.grossAmountInr,
          row.deductionsInr,
          row.netAmountInr,
          row.payoutStatus,
          row.utrNumber,
          row.payoutDate,
          row.voucherPdfUrl,
        ]
          .map(escapeCsv)
          .join(','),
      ),
    ].join('\r\n');

    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="statement-${dto.month}.csv"`,
    );

    return response.send('\uFEFF' + csv);
  }

  @Get('pdf')
  async downloadMonthlyStatementPdf(
    @Query('token') token: string,
    @Res() response: Response,
  ) {
    const {userId, role, month} =
      this.statementsService.verifyPdfDownloadToken(token);
    const pdfBuffer =
      await this.statementsService.generateMonthlyStatementPdf(
        userId,
        role,
        month,
      );

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="zoopp-statement-${month}.pdf"`,
    );
    return response.send(pdfBuffer);
  }
}