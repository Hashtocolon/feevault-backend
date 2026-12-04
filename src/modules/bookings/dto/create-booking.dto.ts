import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, Equals, IsArray, IsBoolean, IsIn, IsInt, IsLatitude, IsLongitude,
  IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength, Min, ValidateNested,
} from 'class-validator';
import { CargoLineDto } from '../../cargo/dto/cargo.dto';
import { HIRING_MODELS } from './quote.dto';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const PHONE = /^\+?\d{10,14}$/;

export class PickupDto {
  @IsString() @IsNotEmpty() address: string;
  @Matches(/^\d{6}$/) pincode: string;
  @IsString() @IsNotEmpty() @MaxLength(100) contactPerson: string;
  @Matches(PHONE, { message: 'Enter a valid phone number' }) contactPhone: string;
  @IsLatitude() latitude: number;
  @IsLongitude() longitude: number;
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pickup date must be YYYY-MM-DD' }) pickupDate: string;
  @Matches(HHMM, { message: 'Window start must be HH:mm (24 hour, India time)' }) windowStart: string;
  @Matches(HHMM, { message: 'Window end must be HH:mm (24 hour, India time)' }) windowEnd: string;
  @IsOptional() @IsString() accessInstructions?: string;
  @IsOptional() @IsString() @MaxLength(50) gateDock?: string;
}

export class DropDto {
  @IsString() @IsNotEmpty() address: string;
  @Matches(/^\d{6}$/) pincode: string;
  @IsLatitude() latitude: number;
  @IsLongitude() longitude: number;
  @IsString() @IsNotEmpty() @MaxLength(100) consigneeName: string;
  @Matches(PHONE, { message: 'Enter a valid phone number' }) consigneePhone: string;
  @IsOptional() @IsString() @MaxLength(15) consigneeGstin?: string;   // leave out for an unregistered receiver
  @IsOptional() @IsString() @MaxLength(50) gateDock?: string;
}

export class StatutoryDto {
  @IsString() @IsNotEmpty() @MaxLength(16)
  @Matches(/^[A-Za-z0-9/-]+$/, { message: 'Invoice number can have letters, digits, / and - only' })
  invoiceNumber: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Invoice date must be YYYY-MM-DD' })
  invoiceDate: string;

  @IsInt() @Min(1) invoiceValueMinor: number;

  @IsIn(['existing', 'generate', 'not_required'])
  ewayBillOption: string;

  @IsOptional() @Matches(/^\d{12}$/, { message: 'E-Way Bill must be a 12-digit number' })
  ewayBillNumber?: string;

  @IsOptional() @IsString() @MaxLength(40)
  ewayBillSlipNumber?: string;
}

export class PaymentDto {
  @IsIn(['business_credit']) terms: string;   // PhonePe options come with the payment screens
}

export class CreateBookingDto {
  @IsString() @IsNotEmpty() quoteId: string;
  @IsString() @IsNotEmpty() quoteToken: string;

  @IsOptional() @IsIn(HIRING_MODELS) hiringModel?: string;

  @ValidateNested() @Type(() => PickupDto) pickup: PickupDto;
  @ValidateNested() @Type(() => DropDto) drop: DropDto;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @ValidateNested({ each: true }) @Type(() => CargoLineDto)
  cargoLines: CargoLineDto[];

  @ValidateNested() @Type(() => StatutoryDto) statutory: StatutoryDto;
  @ValidateNested() @Type(() => PaymentDto) payment: PaymentDto;

  @IsBoolean() @Equals(true, { message: 'You must accept the terms' })
  termsAccepted: boolean;

  @IsOptional() @IsBoolean() acceptedCargoConditions?: boolean;

  @IsString() @MinLength(8) @MaxLength(64) idempotencyKey: string;
}
