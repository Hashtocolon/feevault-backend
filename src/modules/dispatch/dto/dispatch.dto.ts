import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CancelBookingDto {
  @IsOptional() @IsString() @MaxLength(100)
  reason?: string;
}

export class EscalateOpsDto {
  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}