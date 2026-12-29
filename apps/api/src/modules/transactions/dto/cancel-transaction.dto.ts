import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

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

export class CancelTransactionDto {
  @ApiProperty({
    example: 'Pelanggan salah memilih barang',
    minLength: 5,
    description: 'Alasan pembatalan transaksi (wajib diisi, minimal 5 karakter)',
  })
  @Transform(rawTrimmedString)
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  reason!: string;
}

