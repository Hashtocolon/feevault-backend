import {
  IsIn, IsLatitude, IsLongitude, IsNotEmpty, IsOptional, IsString, Matches, MaxLength,
} from 'class-validator';

const TYPES = ['warehouse', 'plant', 'dock', 'cold_store'];

export class CreateSavedLocationDto {
  @IsString() @IsNotEmpty() @MaxLength(100)
  label: string;

  @IsOptional() @IsIn(TYPES)
  type?: string;

  @IsString() @IsNotEmpty()
  address: string;

  @Matches(/^\d{6}$/, { message: 'Enter a valid 6-digit pincode' })
  pincode: string;

  @IsOptional() @IsString() @MaxLength(100)
  city?: string;

  @IsOptional() @IsString() @MaxLength(100)
  state?: string;

  @IsString() @IsNotEmpty() @MaxLength(100)
  contactPerson: string;

  @Matches(/^\+?\d{10,14}$/, { message: 'Enter a valid phone number' })
  contactPhone: string;

  @IsOptional() @IsString() @MaxLength(50)
  gateDockNumber?: string;

  @IsOptional() @IsString()
  accessNotes?: string;

  @IsLatitude()
  latitude: number;

  @IsLongitude()
  longitude: number;
}

export class UpdateSavedLocationDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100)
  label?: string;

  @IsOptional() @IsIn(TYPES)
  type?: string;

  @IsOptional() @IsString() @IsNotEmpty()
  address?: string;

  @IsOptional() @Matches(/^\d{6}$/, { message: 'Enter a valid 6-digit pincode' })
  pincode?: string;

  @IsOptional() @IsString() @MaxLength(100)
  city?: string;

  @IsOptional() @IsString() @MaxLength(100)
  state?: string;

  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100)
  contactPerson?: string;

  @IsOptional() @Matches(/^\+?\d{10,14}$/, { message: 'Enter a valid phone number' })
  contactPhone?: string;

  @IsOptional() @IsString() @MaxLength(50)
  gateDockNumber?: string;

  @IsOptional() @IsString()
  accessNotes?: string;

  @IsOptional() @IsLatitude()
  latitude?: number;

  @IsOptional() @IsLongitude()
  longitude?: number;
}