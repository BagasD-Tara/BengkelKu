import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod, TransactionStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryTransactionDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: 'TRX-20261201',
    description:
      'Cari berdasarkan nomor transaksi (sebagian atau lengkap, tidak peka huruf besar/kecil)',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: '2026-11-01',
    description: 'Tanggal mulai filter (YYYY-MM-DD, dihitung WIB)',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-11-21',
    description: 'Tanggal akhir filter (YYYY-MM-DD, dihitung WIB)',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  endDate?: string;

  @ApiPropertyOptional({
    enum: TransactionStatus,
    description: 'Filter berdasarkan status transaksi (SELESAI, DIBATALKAN)',
  })
  @IsOptional()
  @IsEnum(TransactionStatus)
  status?: TransactionStatus;

  @ApiPropertyOptional({
    enum: PaymentMethod,
    description: 'Filter berdasarkan metode pembayaran (TUNAI, TRANSFER, QRIS)',
  })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;
}

