import { Module } from '@nestjs/common';
import { DedicatedController } from './dedicated.controller';
import { DedicatedService } from './dedicated.service';

@Module({
  controllers: [DedicatedController],
  providers: [DedicatedService],
  exports: [DedicatedService],
})
export class DedicatedModule {}
