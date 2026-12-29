import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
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

export class UpdateProductDto {
  @ApiPropertyOptional({ example: 'OLI-001', maxLength: 50 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code?: string;

  @ApiPropertyOptional({ example: 'Oli Mesin Yamalube 1L' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    example: 'Yamalube',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @Transform(rawTrimmedString)
  @IsString()
  brand?: string | null;

  @ApiPropertyOptional({ example: 35000, minimum: 0 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  purchasePrice?: number;

  @ApiPropertyOptional({ example: 45000, minimum: 0 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  sellingPrice?: number;

  @ApiPropertyOptional({ example: 'botol' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  unit?: string;

  @ApiPropertyOptional({ example: 5, minimum: 0 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  minimumStock?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Ubah ke false untuk menonaktifkan barang (barang tidak dihapus)',
  })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsBoolean()
  isActive?: boolean;
}
