import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsNotEmpty, IsNumber,
  IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength,
  ValidateNested,
} from 'class-validator';

export class VerifyGstinDto {
  @IsString() @IsNotEmpty() @MaxLength(15)
  gstin: string;

  @IsOptional() @IsUUID()
  bookingId?: string;
}

export class VerifyEwayBillDto {
  @Matches(/^\d{12}$/, { message: 'E-Way Bill must be a 12-digit number' })
  ewayBillNumber: string;

  @IsOptional() @IsUUID()
  bookingId?: string;
}

export class EwayBillItemDto {
  @IsString() @IsNotEmpty() @MaxLength(100)
  description: string;

  @Matches(/^\d{4,8}$/, { message: 'HSN code must be 4 to 8 digits' })
  hsnCode: string;

  @IsNumber() @Min(0.001)
  quantity: number;

  @IsString() @IsNotEmpty() @MaxLength(10)
  unit: string;

  @IsInt() @Min(1)
  taxableValueMinor: number;

  @IsNumber() @Min(0)
  cgstRate: number;

  @IsNumber() @Min(0)
  sgstRate: number;

  @IsNumber() @Min(0)
  igstRate: number;

  @IsOptional() @IsNumber() @Min(0)
  cessRate?: number;
}

export class GenerateEwayBillDto {
  @IsString() @IsNotEmpty() @MaxLength(15)
  consignorGstin: string;

  // leave out for an unregistered receiver, and send consigneeName instead
  @IsOptional() @IsString() @MaxLength(15)
  consigneeGstin?: string;

  @IsOptional() @IsString() @MaxLength(100)
  consigneeName?: string;

  // GST invoice numbers can have at most 16 characters
  @IsString() @IsNotEmpty() @MaxLength(16)
  @Matches(/^[A-Za-z0-9/-]+$/, { message: 'Invoice number can have letters, digits, / and - only' })
  invoiceNumber: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Invoice date must be YYYY-MM-DD' })
  invoiceDate: string;

  @IsInt() @Min(1)
  invoiceValueMinor: number;

  @Matches(/^\d{6}$/, { message: 'From pincode must have 6 digits' })
  fromPincode: string;

  @Matches(/^\d{6}$/, { message: 'To pincode must have 6 digits' })
  toPincode: string;

  // optional, the e-way system calculates its own distance
  @IsOptional() @IsNumber() @Min(1)
  approximateDistanceKm?: number;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50)
  @ValidateNested({ each: true }) @Type(() => EwayBillItemDto)
  items: EwayBillItemDto[];

  @IsOptional() @IsUUID()
  bookingId?: string;

  @IsString() @MinLength(8) @MaxLength(64)
  idempotencyKey: string;
}