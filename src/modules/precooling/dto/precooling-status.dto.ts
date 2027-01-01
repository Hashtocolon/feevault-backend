import { Type, Transform } from 'class-transformer';
import {
  IsNumber,
  IsInt,
  IsBoolean,
  IsDateString,
  IsOptional,
  Min,
  Max,
} from 'class-validator';

const toBoolean = ({ value, obj }: { value: any; obj: any }) => {
  const raw = obj?.isReadingSourceIot ?? value;
  if (raw === true || String(raw).toLowerCase() === 'true') return true;
  if (raw === false || String(raw).toLowerCase() === 'false') return false;
  return Boolean(raw);
};

export class PrecoolingStatusDto {
  @Type(() => Number)
  @IsNumber()
  chamberTemperatureCelsius: number;

  @Type(() => Number)
  @IsNumber()
  targetSetpointCelsius: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  preCoolingDurationMinutes: number;

  @Transform(toBoolean)
  @IsBoolean()
  isReadingSourceIot: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  iotBatteryLevelPercent?: number;

  @IsDateString()
  timeTargetReached: string;
}