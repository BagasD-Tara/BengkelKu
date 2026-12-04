import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

function rawTrimmedString({
  obj,
  key,
}: {
  obj?: Record<string, unknown>;
  key: string;
}) {
  const raw = obj?.[key];
  return typeof raw === 'string' ? raw.trim() : raw;
}

export class CreateProductDto {
  @ApiProperty({ example: 'OLI-001', maxLength: 50 })
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code!: string;

  @ApiProperty({ example: 'Oli Mesin Yamalube 1L' })
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ format: 'uuid' })
  @Transform(({ obj, key }) => obj?.[key])
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({
    example: 'Yamalube',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @Transform(rawTrimmedString)
  @IsString()
  brand?: string | null;

  @ApiProperty({ example: 35000, minimum: 0 })
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  purchasePrice!: number;

  @ApiProperty({ example: 45000, minimum: 0 })
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  sellingPrice!: number;

  @ApiProperty({ example: 'botol' })
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  unit!: string;

  @ApiPropertyOptional({ example: 5, minimum: 0, default: 0 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  minimumStock?: number;

  @ApiPropertyOptional({
    example: 10,
    minimum: 0,
    description: 'Stok awal; jika > 0 dicatat sebagai movement MASUK',
  })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  initialStock?: number;
}
