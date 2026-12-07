import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Headers,
  Req,
  Res,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { ConsigneeService } from './consignee.service';
import { renderConsigneePortalHtml, renderConsigneeErrorHtml } from './consignee-portal.html';

@Controller('consignee')
export class ConsigneeController {
  constructor(private readonly consigneeService: ConsigneeService) {}

  @Get('portal')
  async getConsigneePortal(
    @Query('token') queryToken: string,
    @Headers('x-share-token') headerToken: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = queryToken || headerToken || '';
    const accept = String(req.headers.accept || '');
    const wantsHtml = accept.includes('text/html') && !req.headers['x-requested-with'];

    if (!wantsHtml) {
      return this.consigneeService.getConsigneePortal(token);
    }

    try {
      const data = await this.consigneeService.getConsigneePortal(token);
      res.removeHeader('Content-Security-Policy');
      res.type('text/html; charset=utf-8');
      return renderConsigneePortalHtml(data, token);
    } catch (err: any) {
      res.removeHeader('Content-Security-Policy');
      res.status(err?.status || 400).type('text/html; charset=utf-8');
      return renderConsigneeErrorHtml(err?.message || 'Invalid or expired consignee portal link.');
    }
  }

  @Post('portal/verify-otp')
  async verifyDeliveryOtp(
    @Body() body: any,
    @Query('token') queryToken: string,
    @Headers('x-share-token') headerToken?: string,
  ) {
    const token = body?.token || queryToken || headerToken;
    const otp = body?.otp || body?.deliveryOtp || body?.code;
    return this.consigneeService.verifyDeliveryOtp(token, otp);
  }

  @Post('portal/outcome')
  async submitReceiverOutcome(
    @Body() body: any,
    @Query('token') queryToken: string,
    @Headers('x-share-token') headerToken?: string,
  ) {
    const token = body?.token || queryToken || headerToken;
    const outcome =
      body?.outcome ||
      body?.decision ||
      body?.status ||
      body?.selectedOutcome ||
      'full_acceptance';
    const note = body?.note || body?.reason || body?.remarks;

    return this.consigneeService.submitReceiverOutcome(token, outcome, note, body);
  }

  @Post('portal/upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadProofFile(
    @Query('token') queryToken: string,
    @Headers('x-share-token') headerToken: string,
    @UploadedFile() file: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    if (!file) {
      throw new BadRequestException('File is required.');
    }
    return this.consigneeService.uploadProofToCloudinary(queryToken || headerToken, file);
  }
}
