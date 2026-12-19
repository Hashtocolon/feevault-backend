import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { MasterService } from './master.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('master')
@UseGuards(JwtAuthGuard)
export class MasterController {
  constructor(private readonly masterService: MasterService) {}

 @Get('hiring-models')
getAvailableHiringModels(@Req() req: any) {
  const userId = req.user?.id ?? req.user?.userId ?? req.user?.sub;
  return this.masterService.getAvailableHiringModels(userId);
}

@Get('cargo-categories')
getCargoCategories() {
  return this.masterService.getCargoCategories();
}

  @Get('serviceability')
  checkServiceability(
    @Query('originPincode') originPincode: string,
    @Query('destinationPincode') destinationPincode: string,
    @Query('serviceType') serviceType = 'FTL',
    @Query('originLat') originLat?: string,
    @Query('originLng') originLng?: string,
    @Query('destinationLat') destinationLat?: string,
    @Query('destinationLng') destinationLng?: string,
  ) {
    return this.masterService.checkServiceability(
      originPincode,
      destinationPincode,
      serviceType,
      originLat != null ? Number(originLat) : undefined,
      originLng != null ? Number(originLng) : undefined,
      destinationLat != null ? Number(destinationLat) : undefined,
      destinationLng != null ? Number(destinationLng) : undefined,
    );
  }

  @Get('vehicle-classes')
  getVehicleClasses(@Query('hiringModel') hiringModel?: string) {
    return this.masterService.getVehicleClasses(hiringModel);
  }

  @Get('temp-bands')
  getTemperatureBands(@Query('vehicleClassId') vehicleClassId?: string) {
    return this.masterService.getTemperatureBands(vehicleClassId);
  }

  @Get('packaging-types')
  getPackagingTypes() {
    return this.masterService.getPackagingTypes();
  }

  @Get('dietary-flags')
  getDietaryFlags() {
    return this.masterService.getDietaryFlags();
  }

  @Get('handling-instructions')
  getHandlingInstructions() {
    return this.masterService.getHandlingInstructions();
  }
}