import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNotEmpty, IsNumber,
  IsString, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class CargoLineDto {
  @IsString() @IsNotEmpty()
  category: string;

  @IsString() @IsNotEmpty() @MaxLength(300)
  description: string;

  @IsString() @IsNotEmpty()
  packagingType: string;

  @IsInt() @Min(1)
  quantityCartons: number;

  @IsNumber() @Min(0.1)
  weightKg: number;

  @IsInt() @Min(0)
  declaredValueMinor: number;

  @IsIn(['vegetarian', 'non_vegetarian', 'jain', 'halal'])
  dietaryFlag: string;

  @IsArray() @IsString({ each: true })   // an empty array is allowed
  allergens: string[];
}

export class CompatibilityCheckDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @ValidateNested({ each: true }) @Type(() => CargoLineDto)
  cargoLines: CargoLineDto[];

  @IsString() @IsNotEmpty()
  tempBandId: string;

  @IsString() @IsNotEmpty()
  vehicleClassId: string;
}