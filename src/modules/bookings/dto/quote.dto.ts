import { IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export const HIRING_MODELS = ['on_call', 'dedicated_vehicle', 'monthly_contract', 'annual_contract'];

export class GenerateQuoteDto {
  @Matches(/^\d{6}$/, { message: 'Enter a valid 6-digit pickup pincode' })
  originPincode: string;

  @Matches(/^\d{6}$/, { message: 'Enter a valid 6-digit drop pincode' })
  destinationPincode: string;

  @IsString() @IsNotEmpty()
  vehicleClassId: string;

  @IsString() @IsNotEmpty()
  tempBandId: string;

  @IsNumber() @Min(0.1)
  totalWeightKg: number;

  // Phase 1: one pickup and one drop only
  @IsOptional() @IsInt() @Min(0) @Max(0)
  intermediateStopsCount?: number;

  @IsOptional() @IsIn(HIRING_MODELS)
  hiringModel?: string;

  @IsOptional() @IsUUID()
  contractId?: string;

  @IsOptional() @IsNumber()
  originLat?: number;

  @IsOptional() @IsNumber()
  originLng?: number;

  @IsOptional() @IsNumber()
  destinationLat?: number;

  @IsOptional() @IsNumber()
  destinationLng?: number;
}
