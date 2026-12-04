import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ComplianceService } from './compliance.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  VerifyGstinDto, VerifyEwayBillDto, GenerateEwayBillDto,
} from './dto/compliance.dto';

@Controller('compliance')
@UseGuards(JwtAuthGuard)
export class ComplianceController {
  constructor(private readonly complianceService: ComplianceService) {}

  private userId(req: any): string {
    return req.user?.id ?? req.user?.userId ?? req.user?.sub;
  }

  @Post('gstin/verify')
  @HttpCode(200)
  verifyGstin(@Req() req: any, @Body() dto: VerifyGstinDto) {
    return this.complianceService.verifyConsigneeGstin(dto, this.userId(req));
  }

  @Post('ewaybill/verify')
  @HttpCode(200)
  verifyEwayBill(@Req() req: any, @Body() dto: VerifyEwayBillDto) {
    return this.complianceService.verifyExistingEwayBill(dto, this.userId(req));
  }

  @Post('ewaybill/generate')
  generate(@Req() req: any, @Body() dto: GenerateEwayBillDto) {
    return this.complianceService.generateEwayBill(dto, this.userId(req));
  }
}