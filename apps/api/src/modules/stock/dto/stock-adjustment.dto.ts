import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, IsUUID, Min } from 'class-validator';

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

export class StockAdjustmentDto {
  @ApiProperty({ format: 'uuid', description: 'UUID barang' })
  @Transform(({ obj, key }) => obj?.[key])
  @IsUUID()
  productId!: string;

  @ApiProperty({
    example: 12,
    minimum: 0,
    description: 'Jumlah stok baru hasil perhitungan fisik (minimal 0)',
  })
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  newQuantity!: number;

  @ApiProperty({
    example: 'Hasil stock opname bulanan',
    description: 'Alasan/catatan penyesuaian stok (wajib diisi)',
  })
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  notes!: string;
}

