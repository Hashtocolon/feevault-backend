import { Controller, Get, Post, Body, Req, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ConsentService } from './consent.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('consents')
export class ConsentController {
  constructor(private readonly consentService: ConsentService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  async getConsents(@CurrentUser('userId') userId: string) {
    return this.consentService.getConsents(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async saveConsents(
    @Body() body: any,
    @Req() req: Request,
    @CurrentUser('userId') userId: string,
  ) {
    const forwarded = req.headers['x-forwarded-for'];
    const ip =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim()) ||
      req.ip ||
      null;
    const userAgent = (req.headers['user-agent'] as string) || null;
    return this.consentService.saveConsents(body, userId, ip, userAgent);
  }
}
