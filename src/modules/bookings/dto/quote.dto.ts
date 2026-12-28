import { IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export const HIRING_MODELS = ['on_call', 'ad_hoc_3pl', 'dedicated_vehicle', 'monthly_contract', 'annual_contract'];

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

  // Supports 1 pickup/drop or multiple intermediate stops
  @IsOptional() @IsInt() @Min(0) @Max(10)
  intermediateStopsCount?: number;

  @IsOptional() @IsNumber()
  distanceKm?: number;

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
