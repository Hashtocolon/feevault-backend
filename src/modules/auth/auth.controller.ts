import {
  Controller,
  Post,
  Delete,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import {
  SendOtpDto,
  VerifyOtpDto,
  RefreshTokenDto,
  LogoutDto,
  RegisterDeviceDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('otp/send')
  @HttpCode(HttpStatus.ACCEPTED)
  async sendOtp(@Body() dto: SendOtpDto) {
    const data = await this.authService.sendOtp(dto.mobileNumber, dto.channel, dto.role);
    return {
      success: true,
      message: 'OTP sent successfully',
      data,
    };
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    const otpValue = (dto.code || dto.otp) as string;
    const data = await this.authService.verifyOtp(
      dto.mobileNumber,
      otpValue,
      dto.role,
      dto.otpSessionId,
      dto.deviceId,
      {
        deviceType: dto.deviceType,
        appVersion: dto.appVersion,
        fcmToken: dto.fcmToken,
        preferredLanguage: dto.preferredLanguage,
        acceptedTerms: dto.acceptedTerms,
      },
    );
    return {
      success: true,
      message: 'OTP verified successfully. Login successful.',
      data,
    };
  }

  @Post('otp/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  async resendOtp(@Body() dto: SendOtpDto) {
    const data = await this.authService.sendOtp(dto.mobileNumber, dto.channel, dto.role);
    return {
      success: true,
      message: 'A new OTP has been sent successfully',
      data,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto) {
    const data = await this.authService.refreshToken(dto.refreshToken, dto.deviceId);
    return {
      success: true,
      message: 'Access token refreshed successfully',
      data,
    };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() req: Request,
    @CurrentUser('userId') userId: string,
    @CurrentUser('role') role: string,
    @Body() dto: LogoutDto,
  ) {
    const authHeader = req.headers['authorization'] || '';
    const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    await this.authService.logout(accessToken, dto?.refreshToken, userId, dto?.deviceId, role);
  }

  @Post('device/register')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async registerDevice(
    @CurrentUser('userId') userId: string,
    @CurrentUser('role') role: string,
    @Body() dto: RegisterDeviceDto,
  ) {
    const data = await this.authService.registerDevice(userId, role, dto);
    return {
      success: true,
      message: 'Device and push token registered successfully',
      data,
    };
  }

  @Delete('account')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async deleteAccount(
    @Req() req: Request,
    @CurrentUser('userId') userId: string,
    @CurrentUser('role') role: string,
  ) {
    const authHeader = req.headers['authorization'] || '';
    const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const data = await this.authService.deleteAccount(userId, role, accessToken);
    return {
      success: true,
      message: 'Account deactivated and scheduled for DPDP deletion.',
      data,
    };
  }
}
