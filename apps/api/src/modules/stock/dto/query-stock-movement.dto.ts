import { ApiPropertyOptional } from '@nestjs/swagger';
import { MovementType } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryStockMovementDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filter berdasarkan UUID barang',
  })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({
    enum: MovementType,
    description: 'Filter berdasarkan jenis pergerakan stok (MASUK, JUAL, BATAL, PENYESUAIAN)',
  })
  @IsOptional()
  @IsEnum(MovementType)
  movementType?: MovementType;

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
}

