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
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { randomUUID } from 'crypto';
import * as path from 'path';
import * as fs from 'fs';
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

  @Post('portal/claim')
  @UseInterceptors(
    FilesInterceptor('evidenceFiles', 5, {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const dir = path.join(process.cwd(), 'uploads', 'claims');
          fs.mkdirSync(dir, { recursive: true });
          cb(null, dir);
        },
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname || '.jpg').toLowerCase() || '.jpg';
          cb(null, `${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024, files: 5 },
    }),
  )
  async submitPortalClaim(
    @Body() body: any,
    @Query('token') queryToken: string,
    @Headers('x-share-token') headerToken: string | undefined,
    @UploadedFiles() files: any[],
  ) {
    const token = body?.token || queryToken || headerToken;
    return this.consigneeService.submitPortalClaim(token, body, files || []);
  }

  @Post('portal/rating')
  async submitPortalRating(
    @Body() body: any,
    @Query('token') queryToken: string,
    @Headers('x-share-token') headerToken?: string,
  ) {
    const token = body?.token || queryToken || headerToken;
    return this.consigneeService.submitPortalRating(token, body);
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
