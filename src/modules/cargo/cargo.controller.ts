import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { CargoService } from './cargo.service';
import { CompatibilityCheckDto } from './dto/cargo.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('cargo')
@UseGuards(JwtAuthGuard)
export class CargoController {
  constructor(private readonly cargoService: CargoService) {}

  @Post('compatibility-check')
  @HttpCode(200)
  check(@Body() dto: CompatibilityCheckDto): Promise<any> {
    return this.cargoService.checkCargoCompatibility(dto);
  }
}