import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export enum StockStatusFilter {
  ALL = 'ALL',
  LOW = 'LOW',
  OUT = 'OUT',
  AVAILABLE = 'AVAILABLE',
}

export class QueryProductDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Cari berdasarkan nama atau kode barang' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filter berdasarkan UUID kategori',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    enum: StockStatusFilter,
    default: StockStatusFilter.ALL,
    description: 'Filter status stok: ALL, LOW, OUT, AVAILABLE',
  })
  @IsOptional()
  @IsEnum(StockStatusFilter)
  stockStatus?: StockStatusFilter = StockStatusFilter.ALL;

  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description: 'Filter status aktif barang (default: true)',
  })
  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = obj?.[key];
    if (raw === undefined || raw === null || raw === '') return true;
    if (raw === 'true' || raw === true) return true;
    if (raw === 'false' || raw === false) return false;
    return raw;
  })
  @IsBoolean()
  isActive?: boolean = true;
}
