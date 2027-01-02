
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
  BadRequestException,
  Param,
  Query,
} from '@nestjs/common';

import { FileInterceptor, FileFieldsInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { DriverService } from './driver.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

import { SubmitBankDetailsDto } from './dto/submit-bank-details.dto';
import { SubmitBackgroundCheckDto } from './dto/submit-background-check.dto';

// =====================================================
// BACKGROUND VERIFICATION FILE UPLOAD DIRECTORY
// =====================================================

const backgroundUploadDir = join(
  process.cwd(),
  'uploads',
  'driver-background',
);

if (!existsSync(backgroundUploadDir)) {
  mkdirSync(backgroundUploadDir, { recursive: true });
}

// =====================================================
// DRIVER CONTROLLER
// =====================================================

@Controller('driver')
export class DriverController {
  constructor(private readonly driverService: DriverService) {}

  @Get('dashboard')
  @UseGuards(JwtAuthGuard)
  async getDashboard(
    @CurrentUser('userId') userId: string,
  ) {
    const data = await this.driverService.getDashboard(userId);
    return {
      success: true,
      data,
    };
  }

  // =====================================================
  // API 9.2: UPDATE DRIVER DUTY STATUS
  // PATCH /api/v1/driver/duty/status
  // =====================================================

  @Patch('duty/status')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async toggleDuty(
    @CurrentUser('userId') userId: string,
    @Body() body: any,
  ) {
    const data = await this.driverService.toggleDutyStatus(
      userId,
      body,
    );

    return {
      success: true,
      message:
        data.dutyStatus === 'ONLINE'
          ? 'You are now ONLINE. Ready to receive Zoopp dispatch waves.'
          : 'Duty status set to OFFLINE. Location tracking stopped.',
      data,
    };
  }

  // =====================================================
  // DRIVER COMPLIANCE CALENDAR
  // GET /api/v1/driver/compliance/calendar
  // =====================================================

  @Get('compliance/calendar')
  @UseGuards(JwtAuthGuard)
  async getCompliance(
    @CurrentUser('userId') userId: string,
  ) {
    const data =
      await this.driverService.getComplianceCalendar(userId);

    return {
      success: true,
      data,
    };
  }

  // =====================================================
  // RENEW COMPLIANCE DOCUMENT
  // POST /api/v1/driver/compliance/documents/renew
  // =====================================================

  @Post('compliance/documents/renew')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('documentFile', {
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
    }),
  )
  async renewComplianceDocument(
    @CurrentUser('userId') userId: string,
    @Body() body: any,
    @UploadedFile() file: any,
  ) {
    return this.driverService.renewComplianceDocument(userId, body, file);
  }


  // ==============================================
  // API 6.1: SUBMIT BANK ACCOUNT & UPI DETAILS
  // POST /api/v1/driver/kyc/bank
  // =====================================================

  @Post('kyc/bank')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async submitBankDetails(
    @CurrentUser('userId') userId: string,
    @Body() dto: SubmitBankDetailsDto,
  ) {
    return this.driverService.submitBankDetails(
      userId,
      dto,
    );
  }

  // =====================================================
  // API 7.1: DRIVER BACKGROUND & POLICE VERIFICATION
  // POST /api/v1/driver/kyc/background-check
  // =====================================================

  @Post('kyc/background-check')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('documentFile', {
      limits: {
        fileSize: 10 * 1024 * 1024,
      },

      fileFilter: (req, file, callback) => {
        const allowedTypes = [
          'application/pdf',
          'image/jpeg',
          'image/png',
        ];

        if (!allowedTypes.includes(file.mimetype)) {
          return callback(
            new BadRequestException(
              'Only PDF, JPG and PNG documents are allowed.',
            ),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  async submitBackgroundCheck(
    @CurrentUser('userId') userId: string,
    @Body() dto: SubmitBackgroundCheckDto,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Police verification certificate document is required.',
      );
    }

    return this.driverService.submitBackgroundCheck(
      userId,
      dto,
      file,
    );
  }

  // =====================================================
  // API 8.1: APPLICATION VERIFICATION STATUS
  // GET /api/v1/driver/profile/verification-status
  // =====================================================

  @Get('kyc/file-url')
  @UseGuards(JwtAuthGuard)
  async getSignedKycFileUrl(
    @CurrentUser('userId') userId: string,
    @CurrentUser('role') role: string,
    @Query('ref') ref: string,
  ) {
    const data = await this.driverService.getSignedKycFileUrl(userId, role, ref);
    return {
      success: true,
      message: 'Signed document URL generated successfully',
      data,
    };
  }

  @Get('onboarding')
  @UseGuards(JwtAuthGuard)
  async getOnboardingResume(@CurrentUser('userId') userId: string) {
    const data = await this.driverService.getOnboardingResume(userId);
    return {
      success: true,
      message: 'Onboarding state retrieved successfully',
      data,
    };
  }

  @Get('fleet/link-status')
  @UseGuards(JwtAuthGuard)
  async getFleetLinkStatus(@CurrentUser('userId') userId: string) {
    const data = await this.driverService.getFleetLinkStatus(userId);
    return {
      success: true,
      message: 'Fleet link status retrieved successfully',
      data,
    };
  }

  @Get('fleet/requests')
  @UseGuards(JwtAuthGuard)
  async getFleetRequests(@CurrentUser('userId') userId: string) {
    const data = await this.driverService.getFleetRequests(userId);
    return {
      success: true,
      message: 'Fleet link requests retrieved successfully',
      data,
    };
  }

  @Post('fleet/requests/:requestId/decision')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async decideFleetRequest(
    @CurrentUser('userId') userId: string,
    @Param('requestId') requestId: string,
    @Body() body: { decision: string; reason?: string },
  ) {
    const data = await this.driverService.decideFleetRequest(
      userId,
      requestId,
      body?.decision,
      body?.reason,
    );
    return {
      success: true,
      message: 'Fleet link request updated successfully',
      data,
    };
  }

  @Post('fcm-token')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async registerFcmToken(
    @CurrentUser('userId') userId: string,
    @Body('fcmToken') fcmToken: string,
  ) {
    const data = await this.driverService.registerFcmToken(userId, fcmToken);
    return { success: true, data };
  }

  @Get('notifications')
  @UseGuards(JwtAuthGuard)
  async getDriverNotifications(
    @CurrentUser('userId') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const data = await this.driverService.getDriverNotifications(
      userId,
      Number(page) || 1,
      Number(limit) || 20,
    );
    return { success: true, data };
  }

  @Patch('notifications/read-all')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async markAllNotificationsRead(@CurrentUser('userId') userId: string) {
    const data = await this.driverService.markAllNotificationsRead(userId);
    return { success: true, data };
  }

  @Patch('notifications/:id/read')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async markNotificationRead(
    @CurrentUser('userId') userId: string,
    @Param('id') id: string,
  ) {
    const data = await this.driverService.markNotificationRead(userId, id);
    return { success: true, data };
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  async getDriverProfile(@CurrentUser('userId') userId: string) {
    const data = await this.driverService.getDriverProfileSummary(userId);
    return {
      success: true,
      data,
    };
  }

  @Get('profile/verification-status')
  @UseGuards(JwtAuthGuard)
  async getVerificationStatus(
    @CurrentUser('userId') userId: string,
  ) {
    return this.driverService.getVerificationStatus(userId);
  }
  @Get('debug/partner-role-schema')
  @UseGuards(JwtAuthGuard)
  async inspectPartnerRoleSchema() {
    const data = await this.driverService.inspectPartnerRoleSchema();

    return {
      success: true,
      message: 'Database schema inspected successfully',
      data,
    };
  }
  @Post('profile/role')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async selectPartnerRole(
    @CurrentUser('userId') userId: string,
    @Body() body: { partnerRole: string },
  ) {
    const data = await this.driverService.selectPartnerRole(
      userId,
      body,
    );

    return {
      success: true,
      message: 'Partner role saved successfully',
      data,
    };
  }
  @Post('fleet/link')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async linkToFleet(
    @CurrentUser('userId') userId: string,
    @Body()
    body: {
      fleetCode?: string;
      ownerMobileNumber?: string;
    },
  ) {
    const data = await this.driverService.linkToFleet(userId, body);

    return {
      success: true,
      message:
        'Fleet link request submitted successfully. Awaiting fleet owner approval.',
      data,
    };
  }
  // API 3.1 - Submit Personal and Driving Licence KYC
  @Post('kyc/personal')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'profilePhoto', maxCount: 1 },
        { name: 'aadhaarFrontPhoto', maxCount: 1 },
        { name: 'dlFrontPhoto', maxCount: 1 },
        { name: 'dlBackPhoto', maxCount: 1 },
      ],
      {
        limits: {
          fileSize: 5 * 1024 * 1024,
          files: 4,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
          const docTypes = [...imageTypes, 'application/pdf'];
          const allowedTypes =
            file.fieldname === 'profilePhoto' ? imageTypes : docTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                file.fieldname === 'profilePhoto'
                  ? 'Profile photo must be JPG, PNG or WEBP'
                  : 'Only JPG, PNG, WEBP images and PDF files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitPersonalKyc(
    @CurrentUser('userId') userId: string,
    @Body()
    body: {
      fullName: string;
      dateOfBirth: string;
      panNumber: string;
      aadhaarNumber: string;
      dlNumber: string;
      dlExpiryDate: string;
    },
    @UploadedFiles()
    files: {
      profilePhoto?: any[];
      aadhaarFrontPhoto?: any[];
      dlFrontPhoto?: any[];
      dlBackPhoto?: any[];
    },
  ) {
    const data = await this.driverService.submitPersonalKyc(
      userId,
      body,
      files,
    );

    return {
      success: true,
      message:
        'Personal KYC, Aadhaar and Driving License submitted successfully',
      data,
    };
  }
  // API 4.0 - List Dynamic Vehicle Classes
  @Get('vehicle-classes')
  @UseGuards(JwtAuthGuard)
  async getVehicleClasses() {
    const data = await this.driverService.getVehicleClasses();
    return {
      success: true,
      data,
    };
  }

  // API 4.1 - Register Vehicle and Upload Documents
  @Post('kyc/vehicle')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'rcPhoto', maxCount: 1 },
        { name: 'insuranceDoc', maxCount: 1 },
        { name: 'goodsInsuranceDoc', maxCount: 1 },
        { name: 'fitnessDoc', maxCount: 1 },
        { name: 'permitDoc', maxCount: 1 },
        { name: 'emissionDoc', maxCount: 1 },
        { name: 'taxDoc', maxCount: 1 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 7,
        },
        fileFilter: (_req, file, callback) => {
          const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/webp',
            'application/pdf',
          ];

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                'Only JPG, PNG, WEBP and PDF documents are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async registerVehicle(
    @CurrentUser('userId') userId: string,
    @Body()
    body: {
      vehicleNumber: string;
      vehicleClass: string;
      payloadCapacityKg: string;
      isNewVehicle?: string | boolean;
      fitnessExpiryDate?: string;
      permitExpiryDate: string;
      insuranceExpiryDate?: string;
      emissionExpiryDate?: string;
      taxExpiryDate?: string;
    },
    @UploadedFiles()
    files: {
      rcPhoto?: any[];
      insuranceDoc?: any[];
      goodsInsuranceDoc?: any[];
      fitnessDoc?: any[];
      permitDoc?: any[];
      emissionDoc?: any[];
      taxDoc?: any[];
    },
  ) {
    const data = await this.driverService.registerVehicle(
      userId,
      body,
      files,
    );

    return {
      success: true,
      message:
        'Vehicle details and compliance documents submitted successfully',
      data,
    };
  }
  // API 5.1 - Reefer Hygiene KYC
  @Post('kyc/reefer-hygiene')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'calibrationCert', maxCount: 1 },
        { name: 'pestControlCert', maxCount: 1 },
        { name: 'containerInteriorPhoto', maxCount: 1 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 3,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = [
            'image/jpeg',
            'image/png',
            'image/webp',
          ];

          const certificateTypes = [
            ...imageTypes,
            'application/pdf',
          ];

          const allowedTypes =
            file.fieldname === 'containerInteriorPhoto'
              ? imageTypes
              : certificateTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                `Invalid file format for ${file.fieldname}`,
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitReeferHygiene(
    @CurrentUser('userId') userId: string,
    @Body()
    body: {
      vehicleId: string;
      compartmentCount?: string;
      reeferMake: string;
      reeferModel: string;
      reeferSerialNumber: string;
      minTempCapabilityCelsius: string;
      maxTempCapabilityCelsius: string;
      calibrationExpiryDate: string;
    },
    @UploadedFiles()
    files: {
      calibrationCert?: any[];
      pestControlCert?: any[];
      containerInteriorPhoto?: any[];
    },
  ) {
    const data = await this.driverService.submitReeferHygiene(
      userId,
      body,
      files,
    );

    return {
      success: true,
      message:
        'Reefer specifications and hygiene compliance submitted successfully',
      data,
    };
  }
  // DEBUG: Inspect trip and cargo database structure
  @Get('debug/trip-cargo-schema')
  @UseGuards(JwtAuthGuard)
  async inspectTripCargoSchema() {
    const data = await this.driverService.inspectTripCargoSchema();

    return {
      success: true,
      message: 'Trip and cargo schema inspected successfully',
      data,
    };
  }


  // API 16.1 - Submit Cargo Condition & Core Temperature Intake Check
  @Post('trips/:tripId/pickup/cargo-check')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'cargoIntakeTempProbePhoto', maxCount: 1 },
        { name: 'cargoPhotos', maxCount: 10 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 11,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
          const docTypes = [...imageTypes, 'application/pdf'];
          const allowedTypes =
            file.fieldname === 'profilePhoto' ? imageTypes : docTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                file.fieldname === 'profilePhoto'
                  ? 'Profile photo must be JPG, PNG or WEBP'
                  : 'Only JPG, PNG, WEBP images and PDF files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitCargoIntakeCheck(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      cargoIntakeTempCelsius: string;
      tempProbeId: string;
      packagingCondition: string;
      labelCompliance: string;
      cargoAccepted: string;
    },
    @UploadedFiles()
    files: {
      cargoIntakeTempProbePhoto?: any[];
      cargoPhotos?: any[];
    },
  ) {
    const data = await this.driverService.submitCargoIntakeCheck(
      userId,
      tripId,
      body,
      files,
    );

    return {
      success: true,
      message:
        data.cargoCheckStatus === 'ACCEPTED'
          ? 'Cargo condition check passed. Proceeding to loading.'
          : 'Cargo refused. Proceed to cargo refusal details.',
      data,
    };
  }
  @Get('debug/my-trips')
  @UseGuards(JwtAuthGuard)
  async debugMyTrips(@CurrentUser('userId') userId: string) {
    const data = await this.driverService.getMyTripsForDebug(userId);

    return {
      success: true,
      data,
    };
  }

  // API 17.1 - Submit Cargo Refusal with Evidence
  @Post('trips/:tripId/pickup/cargo-refusal')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'shipperAcknowledgementPhoto', maxCount: 1 },
        { name: 'refusalEvidencePhotos', maxCount: 10 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 11,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
          const docTypes = [...imageTypes, 'application/pdf'];
          const allowedTypes =
            file.fieldname === 'profilePhoto' ? imageTypes : docTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                file.fieldname === 'profilePhoto'
                  ? 'Profile photo must be JPG, PNG or WEBP'
                  : 'Only JPG, PNG, WEBP images and PDF files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitCargoRefusal(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      refusalReason: string;
      measuredTempCelsius: string;
      totalLoadedCount: string;
      refusedCount: string;
      quantityUnit: string;
      refusalRemarks: string;
      shipperRepresentativeName: string;
      detentionClaimRequired: string;
    },
    @UploadedFiles()
    files: {
      shipperAcknowledgementPhoto?: any[];
      refusalEvidencePhotos?: any[];
    },
  ) {
    const data = await this.driverService.submitCargoRefusal(
      userId,
      tripId,
      body,
      files,
    );

    return {
      success: true,
      message:
        'Cargo refusal recorded. Evidence saved. Ops notification is pending integration.',
      data,
    };
  }

  // API 18.1 - Submit Loading Proof, Cargo Counts & Door Exposure Log
  @Post('trips/:tripId/pickup/loading')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'boltSealPhoto', maxCount: 1 },
        { name: 'loadingPhotos', maxCount: 10 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 11,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
          const docTypes = [...imageTypes, 'application/pdf'];
          const allowedTypes =
            file.fieldname === 'profilePhoto' ? imageTypes : docTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                file.fieldname === 'profilePhoto'
                  ? 'Profile photo must be JPG, PNG or WEBP'
                  : 'Only JPG, PNG, WEBP images and PDF files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitLoadingProof(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      compartmentNumber: string;
      palletCount: string;
      cartonCount: string;
      cargoDescription: string;
      doorOpenTimestamp: string;
      doorCloseTimestamp: string;
      doorOpenDurationSeconds: string;
      loadingSequenceConfirmed: string;
      boltSealNumber: string;
    },
    @UploadedFiles()
    files: {
      boltSealPhoto?: any[];
      loadingPhotos?: any[];
    },
  ) {
    const data = await this.driverService.submitLoadingProof(
      userId,
      tripId,
      body,
      files,
    );

    return {
      success: true,
      message: 'Loading proof recorded. Proceeding to shipper sign-off.',
      data,
    };
  }

  @Get('trips')
  @UseGuards(JwtAuthGuard)
  async getDriverTrips(
    @CurrentUser('userId') userId: string,
    @Query('status') status?: string,
  ) {
    const data = await this.driverService.getDriverTrips(userId, status);
    return {
      success: true,
      message: 'Driver trips retrieved successfully',
      data,
    };
  }

  @Get('trips/offers')
  @UseGuards(JwtAuthGuard)
  async getPendingOffers(
    @CurrentUser('userId') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const data = await this.driverService.getPendingOffers(
      userId,
      Number(page) || 1,
      Number(limit) || 20,
    );
    return {
      success: true,
      message: 'Pending dispatch offers retrieved successfully',
      data,
    };
  }

  @Get('trips/:tripId')
  @UseGuards(JwtAuthGuard)
  async getDriverTripDetail(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.getDriverTripDetail(userId, tripId);
    return {
      success: true,
      message: 'Trip details retrieved successfully',
      data,
    };
  }

  @Post('location/ping')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async recordLocationPing(
    @CurrentUser('userId') userId: string,
    @Body()
    body: {
      latitude: number;
      longitude: number;
      speedKmph?: number;
      batteryPercentage?: number;
    },
  ) {
    const data = await this.driverService.recordLocationPing(userId, body);
    return {
      success: true,
      message: 'Location ping recorded',
      data,
    };
  }

  // API 10.1 - Accept Dispatch Job Offer
  @Post('trips/:tripId/accept')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async acceptDispatchOffer(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      acceptedAtLatitude: number | string;
      acceptedAtLongitude: number | string;
    },
  ) {
    const data = await this.driverService.acceptDispatchOffer(
      userId,
      tripId,
      body,
    );

    return {
      success: true,
      message: `Trip ${data.tripId} accepted successfully! Navigation and Pre-Trip checklist unlocked.`,
      data,
    };
  }

  @Post('trips/:tripId/decline')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async declineDispatchOffer(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: { declineReason?: string; remarks?: string },
  ) {
    const data = await this.driverService.declineDispatchOffer(userId, tripId, body);
    return {
      success: true,
      message: `Offer ${data.tripId} declined.`,
      data,
    };
  }

  // API 19.1 - Submit Shipper Sign-Off & Handover
  @Post('trips/:tripId/pickup/signoff')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'shipperSignaturePhoto', maxCount: 1 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 1,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
          const docTypes = [...imageTypes, 'application/pdf'];
          const allowedTypes =
            file.fieldname === 'profilePhoto' ? imageTypes : docTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                file.fieldname === 'profilePhoto'
                  ? 'Profile photo must be JPG, PNG or WEBP'
                  : 'Only JPG, PNG, WEBP images and PDF files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitShipperSignoff(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      shipperContactName: string;
      shipperOtp?: string;
      lorryReceiptNumber: string;
      driverConfirmationCheck: string;
      pickupCompletedTimestamp: string;
    },
    @UploadedFiles()
    files: {
      shipperSignaturePhoto?: any[];
    },
  ) {
    const data = await this.driverService.submitShipperSignoff(
      userId,
      tripId,
      body,
      files,
    );

    return {
      success: true,
      message:
        'Shipper sign-off complete. Trip officially started. Drive safe!',
      data,
    };
  }

  // API 19.0 - Send Shipper Handover OTP
  @Post('trips/:tripId/pickup/signoff/send-otp')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async sendShipperSignoffOtp(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.sendShipperSignoffOtp(
      userId,
      tripId,
    );

    return {
      success: true,
      message: 'Shipper sign-off OTP sent successfully',
      data,
    };
  }

  // API 20.1 - Get Active Trip Status & Live Telematics
  @Get('trips/:tripId/live-status')
  @UseGuards(JwtAuthGuard)
  async getActiveTripLiveStatus(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.getActiveTripLiveStatus(
      userId,
      tripId,
    );

    return {
      success: true,
      data,
    };
  }

  // API 20.3 - Log Transit Door Open / Close Event
  @Post('trips/:tripId/door-event')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logDoorEvent(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      eventType: string;
      compartmentNumber?: number | string;
      reason?: string;
      latitude?: number | string;
      longitude?: number | string;
      notes?: string;
    },
  ) {
    const data = await this.driverService.logDoorEvent(
      userId,
      tripId,
      body,
    );

    return {
      success: true,
      message: 'Door event logged successfully',
      data,
    };
  }
  // API 20.2 - Log Trip Checkpoint / Milestone Update
  @Post('trips/:tripId/checkpoint')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'tollReceiptPhoto', maxCount: 1 },
        { name: 'checkpointPhoto', maxCount: 1 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 2,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
          const docTypes = [...imageTypes, 'application/pdf'];
          const allowedTypes =
            file.fieldname === 'profilePhoto' ? imageTypes : docTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                file.fieldname === 'profilePhoto'
                  ? 'Profile photo must be JPG, PNG or WEBP'
                  : 'Only JPG, PNG, WEBP images and PDF files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async logTripCheckpoint(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
    @UploadedFiles()
    files: {
      tollReceiptPhoto?: any[];
      checkpointPhoto?: any[];
    },
  ) {
    const data = await this.driverService.logTripCheckpoint(
      userId,
      tripId,
      body,
      files,
    );

    return {
      success: true,
      message: 'Checkpoint logged successfully.',
      data,
    };
  }


  // API 21.1 - Submit Manual Temperature Log (2-Hour IoT Fallback)
  @Post('trips/:tripId/temperature/manual-log')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'thermometerPhoto', maxCount: 1 }],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 1,
        },
        fileFilter: (_req, file, callback) => {
          const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
          const docTypes = [...imageTypes, 'application/pdf'];
          const allowedTypes =
            file.fieldname === 'profilePhoto' ? imageTypes : docTypes;

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                file.fieldname === 'profilePhoto'
                  ? 'Profile photo must be JPG, PNG or WEBP'
                  : 'Only JPG, PNG, WEBP images and PDF files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitManualTemperatureLog(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
    @UploadedFiles()
    files: {
      thermometerPhoto?: any[];
    },
  ) {
    const data =
      await this.driverService.submitManualTemperatureLog(
        userId,
        tripId,
        body,
        files,
      );

    return {
      success: true,
      message:
        'Manual temperature reading saved. Clearly labelled as Driver Entered.',
      data,
    };
  }

  // API 21.2 - Get Manual Temperature Logs History
  @Get('trips/:tripId/temperature/logs')
  @UseGuards(JwtAuthGuard)
  async getManualTemperatureLogs(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.getManualTemperatureLogs(userId, tripId);
    return { success: true, data };
  }

  // API 22.1 - Trigger Emergency SOS Incident Alert (trip optional)
  @Post('emergency/sos')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'evidenceMedia', maxCount: 1 }],
      { limits: { fileSize: 10 * 1024 * 1024, files: 1 } },
    ),
  )
  async triggerStandaloneSOS(
    @CurrentUser('userId') userId: string,
    @Body() body: any,
    @UploadedFiles() files: { evidenceMedia?: any[] },
  ) {
    const data = await this.driverService.triggerEmergencySOS(
      userId,
      body?.tripId || null,
      body,
      files || {},
    );
    return {
      success: true,
      message: data.isSilentAlert ? undefined : 'SOS received, ops will call you.',
      data,
    };
  }

  // API 22.2 - Get SOS Incident Status
  @Get('emergency/sos/:sosId')
  @UseGuards(JwtAuthGuard)
  async getSosStatus(
    @CurrentUser('userId') userId: string,
    @Param('sosId') sosId: string,
  ) {
    const data = await this.driverService.getSosStatus(userId, sosId);
    return { success: true, data };
  }

  // API 22.3 - Cancel Non-Silent SOS
  @Post('emergency/sos/:sosId/cancel')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async cancelSos(
    @CurrentUser('userId') userId: string,
    @Param('sosId') sosId: string,
    @Body() body: { reason?: string },
  ) {
    const data = await this.driverService.cancelSos(userId, sosId, body);
    return { success: true, message: 'SOS cancelled', data };
  }

  // API 22.4 - Attach Evidence Media to Existing SOS
  @Post('emergency/sos/:sosId/media')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'evidenceMedia', maxCount: 1 }],
      { limits: { fileSize: 10 * 1024 * 1024, files: 1 } },
    ),
  )
  async attachSosMedia(
    @CurrentUser('userId') userId: string,
    @Param('sosId') sosId: string,
    @UploadedFiles() files: { evidenceMedia?: any[] },
  ) {
    const data = await this.driverService.attachSosMedia(userId, sosId, files || {});
    return { success: true, message: 'SOS media attached', data };
  }

  // API 22.1 - Trigger Emergency SOS Incident Alert (Trip-Scoped)
  @Post('trips/:tripId/emergency/sos')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'evidenceMedia', maxCount: 1 }],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 1,
        },
        fileFilter: (_req, file, callback) => {
          const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/webp',
            'video/mp4',
            'video/quicktime',
          ];

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                'Only JPG, PNG, WEBP, MP4 and MOV files are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async triggerEmergencySOS(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
    @UploadedFiles()
    files: {
      evidenceMedia?: any[];
    },
  ) {
    const data =
      await this.driverService.triggerEmergencySOS(
        userId,
        tripId,
        body,
        files,
      );

    return {
      success: true,
      message: data.opsNotified
        ? 'Emergency SOS transmitted to 24/7 Ops Command Desk.'
        : 'Emergency SOS recorded. Ops notification is pending integration.',
      data,
    };
  }
  // API 23.0 - Send Delivery Receiver OTP
  @Post('trips/:tripId/delivery/send-otp')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async sendDeliveryOtp(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.sendDeliveryOtp(userId, tripId);
    return { success: true, message: 'Delivery receiver OTP sent', data };
  }

  // API 23.2 - Start Delivery Unloading (Door Open)
  @Post('trips/:tripId/delivery/unloading/start')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async startDeliveryUnloading(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.startDeliveryUnloading(userId, tripId);
    return { success: true, message: 'Unloading started', data };
  }

  // API 23.3 - Complete Delivery Unloading (Door Close)
  @Post('trips/:tripId/delivery/unloading/complete')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async completeDeliveryUnloading(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: { doorExceededReason?: string },
  ) {
    const data = await this.driverService.completeDeliveryUnloading(userId, tripId, body || {});
    return { success: true, message: 'Unloading completed', data };
  }

  // API 23.1 - Record Delivery Arrival & Door Exposure
  @Post('trips/:tripId/delivery/arrival')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async recordDeliveryArrival(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
  ) {
    const data =
      await this.driverService.recordDeliveryArrival(
        userId,
        tripId,
        body,
      );

    return {
      success: true,
      message:
        'Delivery arrival and door exposure recorded. Proceeding to handover evidence.',
      data,
    };
  }

  // API 24.1 - Submit Delivery Handover Evidence
  @Post('trips/:tripId/delivery/handover-evidence')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'boltSealCutPhoto', maxCount: 1 },
        { name: 'cargoConditionPhotos', maxCount: 10 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 11,
        },
        fileFilter: (_req, file, callback) => {
          const allowedTypes = [
            'image/jpeg',
            'image/png',
          ];

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                'Only JPG and PNG images are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitDeliveryHandoverEvidence(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
    @UploadedFiles()
    files: {
      boltSealCutPhoto?: any[];
      cargoConditionPhotos?: any[];
    },
  ) {
    const data =
      await this.driverService.submitDeliveryHandoverEvidence(
        userId,
        tripId,
        body,
        files,
      );

    return {
      success: true,
      message:
        'Handover evidence recorded. Proceed to receiver outcome.',
      data,
    };
  }

  // API 25.1 - Record Receiver Outcome Choice
  @Patch('trips/:tripId/delivery/outcome')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async recordDeliveryOutcomeChoice(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: {
      deliveryOutcome: string;
      outcomeSelectedTimestamp: string;
    },
  ) {
    const data =
      await this.driverService.recordDeliveryOutcomeChoice(
        userId,
        tripId,
        body,
      );

    return {
      success: true,
      message: 'Delivery outcome recorded.',
      data,
    };
  }

  // ============================================================
  // API 30.1 - Fetch Ops Disposition Instruction
  // ============================================================

  @Get('trips/:tripId/delivery/disposition')
  @UseGuards(JwtAuthGuard)
  async getOpsDispositionInstruction(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data =
      await this.driverService.getOpsDispositionInstruction(
        userId,
        tripId,
      );

    return {
      success: true,
      data,
    };
  }

  // ============================================================
  // API 30.2 - Acknowledge Ops Disposition Instruction
  // ============================================================

  @Post('trips/:tripId/delivery/disposition-ack')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async acknowledgeOpsDisposition(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      opsTicketRef: string;
      dispositionInstruction: string;
      driverAcknowledged: boolean;
      acknowledgementTimestamp: string;
      opsAgentName: string;
      dispositionDeadlineTimestamp: string;
      driverCurrentLatitude: number;
      driverCurrentLongitude: number;
      driverNote?: string;
    },
  ) {
    const data =
      await this.driverService.acknowledgeOpsDisposition(
        userId,
        tripId,
        body,
      );

    return {
      success: true,
      message:
        'Disposition instruction acknowledged. Deadline monitoring registered.',
      data,
    };
  }


  // API 30.3 - Complete Ops Disposition (Cold Store / Return to Origin)
  @Post('trips/:tripId/delivery/disposition/complete')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async completeOpsDisposition(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body()
    body: {
      handoverTempCelsius?: number | string;
      sealNumber?: string;
      receivedByName?: string;
      completionNotes?: string;
    },
  ) {
    const data = await this.driverService.completeDisposition(
      userId,
      tripId,
      body || {},
    );
    return {
      success: true,
      message: 'Disposition completed. Proceeding to trip expenses.',
      data,
    };
  }

  // ============================================================
  // API 26.1 + 27.1 + 28.1 + 29.1 + 31.1
  // Submit Delivery Proof of Delivery
  // ============================================================

  @Post('trips/:tripId/delivery/pod')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        // API 26.1
        { name: 'receiverSignaturePhoto', maxCount: 1 },
        { name: 'podPhotos', maxCount: 10 },
        { name: 'receiverStampPhoto', maxCount: 1 },

        // API 27.1
        { name: 'quantityMismatchPhotos', maxCount: 10 },

        // API 28.1
        { name: 'excursionPhotos', maxCount: 10 },

        // API 29.1
        { name: 'rejectionPhotos', maxCount: 10 },
        { name: 'receiverRefusalLetterPhoto', maxCount: 1 },

        // API 31.1
        { name: 'receiverCallLogScreenshot', maxCount: 1 },
        { name: 'arrivalEvidencePhoto', maxCount: 1 },
        { name: 'failureEvidencePhotos', maxCount: 10 },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 55,
        },
        fileFilter: (_req, file, callback) => {
          const allowedTypes = [
            'image/jpeg',
            'image/png',
          ];

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                'Only JPG and PNG images are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitFullAcceptancePOD(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
    @UploadedFiles()
    files: {
      // API 26.1
      receiverSignaturePhoto?: any[];
      podPhotos?: any[];
      receiverStampPhoto?: any[];

      // API 27.1
      quantityMismatchPhotos?: any[];

      // API 28.1
      excursionPhotos?: any[];

      // API 29.1
      rejectionPhotos?: any[];
      receiverRefusalLetterPhoto?: any[];

      // API 31.1
      receiverCallLogScreenshot?: any[];
      arrivalEvidencePhoto?: any[];
      failureEvidencePhotos?: any[];
    },
  ) {
    const outcome = String(
      body?.deliveryOutcome || '',
    )
      .trim()
      .toUpperCase();

    if (outcome) {
      await this.driverService.precheckPodSubmission(
        userId,
        tripId,
        outcome,
        body,
      );
    }

    let data: any;
    let message: string;

    // API 26.1 - Full Acceptance
    if (outcome === 'FULL_ACCEPTANCE') {
      data = await this.driverService.submitFullAcceptancePOD(
        userId,
        tripId,
        body,
        files,
      );

      message =
        'Full acceptance POD submitted. Trip delivery complete.';
    }

    // API 27.1 - Partial Acceptance
    else if (outcome === 'PARTIAL_ACCEPTANCE') {
      data = await this.driverService.submitPartialAcceptancePOD(
        userId,
        tripId,
        body,
        files,
      );

      message = 'Partial acceptance POD submitted.';
    }

    // API 28.1 - Excursion Claim
    else if (outcome === 'EXCURSION_CLAIM') {
      data = await this.driverService.submitExcursionClaimPOD(
        userId,
        tripId,
        body,
        files,
      );

      message = 'Excursion claim POD submitted.';
    }

    // API 29.1 - Full Rejection
    else if (outcome === 'FULL_REJECTION') {
      data = await this.driverService.submitFullRejectionPOD(
        userId,
        tripId,
        body,
        files,
      );

      message =
        'Full rejection recorded. Ops disposition workflow initiated.';
    }

    // API 31.1 - Failed Delivery
    else if (outcome === 'FAILED_DELIVERY') {
      data = await this.driverService.submitFailedDeliveryPOD(
        userId,
        tripId,
        body,
        files,
      );

      message = data.shipperNotified
        ? 'Failed delivery recorded. Ops re-delivery ticket raised. Shipper notified.'
        : 'Failed delivery recorded. Ops re-delivery ticket raised. Shipper notification is pending integration.';
    }

    else {
      throw new BadRequestException(
        'Invalid deliveryOutcome. Allowed values: FULL_ACCEPTANCE, PARTIAL_ACCEPTANCE, EXCURSION_CLAIM, FULL_REJECTION, FAILED_DELIVERY',
      );
    }

    return {
      success: true,
      message,
      data,
    };
  }
  // GET /api/v1/driver/trips/:tripId/delivery/epod/checklist
  @Get('trips/:tripId/delivery/epod/checklist')
  @UseGuards(JwtAuthGuard)
  async getEpodChecklist(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.getEpodChecklist(userId, tripId);
    return { success: true, data };
  }

  // GET /api/v1/driver/trips/:tripId/epod
  @Get('trips/:tripId/epod')
  @UseGuards(JwtAuthGuard)
  async getTripEpod(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.getTripEpod(userId, tripId);
    return { success: true, data };
  }

  // ============================================================
  // API 32.1 - SUBMIT FINAL DIGITAL e-POD
  // POST /api/v1/driver/trips/:tripId/delivery/epod/submit
  // ============================================================

  @Post('trips/:tripId/delivery/epod/submit')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async submitFinalEPOD(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
  ) {
    const data = await this.driverService.submitFinalEPOD(
      userId,
      tripId,
      body,
    );

    return {
      success: true,
      message: 'Digital e-POD submitted successfully.',
      data,
    };
  }
  // ============================================================
  // API 33.1 - SUBMIT TRIP EXPENSE
  // ============================================================

  @Post('trips/:tripId/expenses')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        {
          name: 'receiptPhoto',
          maxCount: 1,
        },
      ],
      {
        limits: {
          fileSize: 10 * 1024 * 1024,
          files: 1,
        },
        fileFilter: (_req, file, callback) => {
          const allowedTypes = [
            'image/jpeg',
            'image/png',
            'application/pdf',
          ];

          if (!allowedTypes.includes(file.mimetype)) {
            return callback(
              new BadRequestException(
                'Only JPG, PNG and PDF receipts are allowed',
              ),
              false,
            );
          }

          callback(null, true);
        },
      },
    ),
  )
  async submitTripExpense(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
    @UploadedFiles()
    files: {
      receiptPhoto?: any[];
    },
  ) {
    const data = await this.driverService.submitTripExpense(
      userId,
      tripId,
      body,
      files,
    );

    return {
      success: true,
      message: 'Expense entry recorded.',
      data,
    };
  }


  // ============================================================
  // API 33.2 - GET ALL EXPENSE ENTRIES
  // ============================================================

  @Get('trips/:tripId/expenses')
  @UseGuards(JwtAuthGuard)
  async getTripExpenses(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.getTripExpenses(
      userId,
      tripId,
    );

    return {
      success: true,
      data,
    };
  }
  // DELETE /api/v1/driver/trips/:tripId/expenses/:expenseId
  @Delete('trips/:tripId/expenses/:expenseId')
  @UseGuards(JwtAuthGuard)
  async deleteTripExpense(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Param('expenseId') expenseId: string,
  ) {
    const data = await this.driverService.deleteTripExpense(userId, tripId, expenseId);
    return { success: true, message: 'Expense deleted', data };
  }

  // GET /api/v1/driver/ratings
  @Get('ratings')
  @UseGuards(JwtAuthGuard)
  async getDriverRatings(@CurrentUser('userId') userId: string) {
    const data = await this.driverService.getDriverRatings(userId);
    return { success: true, data };
  }

  // ============================================================
  // API 34.1 - SUBMIT TWO-WAY TRIP RATING
  // POST /api/v1/driver/trips/:tripId/rating
  // ============================================================

  @Post('trips/:tripId/rating')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async submitTripRating(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: any,
  ) {
    const data = await this.driverService.submitTripRating(
      userId,
      tripId,
      body,
    );

    return {
      success: true,
      message:
        'Trip rating submitted successfully. Proceeding to earnings settlement.',
      data,
    };
  }

  @Get('trips/:tripId/chat/messages')
  @UseGuards(JwtAuthGuard)
  async getTripChatMessages(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Query('markRead') markRead?: string,
  ) {
    const data = await this.driverService.getTripChatMessages(
      userId,
      tripId,
      markRead === 'true',
    );
    return { success: true, data };
  }

  @Post('trips/:tripId/chat/messages')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async sendTripChatMessage(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
    @Body() body: { text?: string; clientMessageId?: string },
  ) {
    const data = await this.driverService.sendTripChatMessage(
      userId,
      tripId,
      body?.text || '',
      body?.clientMessageId,
    );
    return { success: true, data };
  }

  @Post('trips/:tripId/call/token')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async generateDriverCallToken(
    @CurrentUser('userId') userId: string,
    @Param('tripId') tripId: string,
  ) {
    const data = await this.driverService.generateDriverAgoraToken(
      userId,
      tripId,
    );
    return { success: true, data };
  }
}

