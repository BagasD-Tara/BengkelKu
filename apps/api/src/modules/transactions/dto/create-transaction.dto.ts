import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsUUID,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class TransactionItemDto {
  @ApiProperty({ format: 'uuid', description: 'UUID barang aktif yang dijual' })
  @Transform(({ obj, key }) => obj?.[key])
  @IsUUID()
  productId!: string;

  @ApiProperty({
    example: 2,
    minimum: 1,
    description: 'Jumlah barang yang dibeli (bilangan bulat minimal 1)',
  })
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateTransactionDto {
  @ApiProperty({
    type: [TransactionItemDto],
    minItems: 1,
    maxItems: 50,
    description:
      'Daftar item belanja (1-50 item; productId duplikat akan digabungkan otomatis)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TransactionItemDto)
  items!: TransactionItemDto[];

  @ApiPropertyOptional({
    example: 5000,
    minimum: 0,
    default: 0,
    description: 'Diskon nominal rupiah per transaksi (0 <= discount <= subtotal)',
  })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj?.[key])
  @IsInt()
  @Min(0)
  discount?: number;

  @ApiProperty({
    enum: PaymentMethod,
    example: PaymentMethod.TUNAI,
    description: 'Metode pembayaran transaksi (TUNAI, TRANSFER, QRIS)',
  })
  @Transform(({ obj, key }) => obj?.[key])
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;
}

