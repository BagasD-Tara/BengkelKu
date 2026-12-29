import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';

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

export class StockInDto {
  @ApiProperty({ format: 'uuid', description: 'UUID barang aktif' })
  @Transform(({ obj, key }) => obj?.[key])
  @IsUUID()
  productId!: string;

  @ApiProperty({
    example: 10,
    minimum: 1,
    description: 'Jumlah barang masuk (minimal 1)',
  })
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty({
    example: 35000,
    minimum: 0,
    description: 'Biaya perolehan per satuan (rupiah)',
  })
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  unitCost!: number;

  @ApiPropertyOptional({
    example: 'Restock dari distributor A',
    type: String,
    nullable: true,
    description: 'Catatan tambahan barang masuk (opsional)',
  })
  @IsOptional()
  @Transform(rawTrimmedString)
  @IsString()
  notes?: string | null;
}

