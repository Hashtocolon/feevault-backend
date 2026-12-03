import {
  Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe,
  Post, Put, Req, UseGuards,
} from '@nestjs/common';
import { SavedLocationsService } from './saved-locations.service';
import { CreateSavedLocationDto, UpdateSavedLocationDto } from './dto/saved-locations.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('customer/saved-locations')
@UseGuards(JwtAuthGuard)
export class SavedLocationsController {
  constructor(private readonly service: SavedLocationsService) {}

  // use the same field name that works in your master controller
  private userId(req: any): string {
    return req.user?.id ?? req.user?.userId ?? req.user?.sub;
  }

  @Get()
  list(@Req() req: any) {
    return this.service.list(this.userId(req));
  }

  @Post()
  create(@Req() req: any, @Body() dto: CreateSavedLocationDto) {
    return this.service.create(this.userId(req), dto);
  }

  @Put(':id')
  update(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSavedLocationDto,
  ) {
    return this.service.update(this.userId(req), id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.service.remove(this.userId(req), id);
  }
}