import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsService } from './products.service';

const PRODUCT_EXAMPLE = {
  id: '77777777-7777-4777-8777-777777777777',
  code: 'OLI-001',
  name: 'Oli Mesin Yamalube 1L',
  categoryId: '33333333-3333-4333-8333-333333333333',
  category: {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Oli & Pelumas',
  },
  brand: 'Yamalube',
  purchasePrice: 35000,
  sellingPrice: 45000,
  stockQuantity: 10,
  minimumStock: 5,
  unit: 'botol',
  isActive: true,
  stockStatus: 'TERSEDIA',
  createdAt: '2026-11-21T03:00:00.000Z',
  updatedAt: '2026-11-21T03:00:00.000Z',
};

@ApiTags('Products')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Roles(Role.OWNER, Role.KASIR)
  @Get()
  @ApiOperation({
    summary: 'Daftar barang dengan pencarian, filter kategori/status stok, dan paginasi',
  })
  @ApiOkResponse({
    description:
      'Daftar barang berpaginasi (field purchasePrice disembunyikan untuk peran KASIR)',
    schema: {
      example: {
        data: [PRODUCT_EXAMPLE],
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Query parameter tidak valid',
    schema: {
      example: {
        message: 'stockStatus must be one of the following values: ALL, LOW, OUT, AVAILABLE',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Akun pengguna tidak aktif',
    schema: {
      example: {
        message: 'Akun pengguna tidak aktif',
        code: 'USER_INACTIVE',
      },
    },
  })
  findAll(@Query() query: QueryProductDto, @CurrentUser('role') role: Role) {
    return this.productsService.findAll(query, role);
  }

  @Roles(Role.OWNER, Role.KASIR)
  @Get('low-stock')
  @ApiOperation({ summary: 'Daftar barang aktif dengan stok menipis atau habis' })
  @ApiOkResponse({
    description:
      'Daftar barang aktif dengan stok <= minimumStock diurutkan dari stok terendah (purchasePrice disembunyikan untuk KASIR)',
    schema: {
      example: {
        data: [
          {
            ...PRODUCT_EXAMPLE,
            stockQuantity: 2,
            minimumStock: 5,
            stockStatus: 'MENIPIS',
          },
        ],
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Query paginasi tidak valid',
    schema: {
      example: {
        message: 'limit must not be greater than 100',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Akun pengguna tidak aktif',
    schema: {
      example: {
        message: 'Akun pengguna tidak aktif',
        code: 'USER_INACTIVE',
      },
    },
  })
  findLowStock(
    @Query() query: PaginationQueryDto,
    @CurrentUser('role') role: Role,
  ) {
    return this.productsService.findLowStock(query, role);
  }

  @Roles(Role.OWNER, Role.KASIR)
  @Get(':id')
  @ApiOperation({ summary: 'Detail barang' })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID barang',
  })
  @ApiOkResponse({
    description:
      'Detail barang (field purchasePrice disembunyikan untuk peran KASIR)',
    schema: {
      example: {
        data: PRODUCT_EXAMPLE,
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'UUID barang tidak valid',
    schema: {
      example: {
        message: 'Validation failed (uuid is expected)',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Barang tidak ditemukan',
    schema: {
      example: {
        message: 'Barang tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('role') role: Role,
  ) {
    return this.productsService.findOne(id, role);
  }

  @Roles(Role.OWNER)
  @Post()
  @ApiOperation({ summary: 'Tambah barang baru (Owner)' })
  @ApiCreatedResponse({
    description: 'Barang berhasil dibuat (initialStock > 0 dicatat sebagai movement MASUK)',
    schema: {
      example: {
        data: PRODUCT_EXAMPLE,
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Payload tidak valid (mis. harga negatif atau field terlarang)',
    schema: {
      example: {
        message: 'sellingPrice must not be less than 0',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Hanya Owner yang dapat menambah barang',
    schema: {
      example: {
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: 'FORBIDDEN',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Kategori tidak ditemukan',
    schema: {
      example: {
        message: 'Kategori tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  @ApiConflictResponse({
    description: 'Kode barang sudah terdaftar',
    schema: {
      example: {
        message: 'Kode barang sudah terdaftar',
        code: 'CODE_ALREADY_EXISTS',
      },
    },
  })
  create(
    @Body() dto: CreateProductDto,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: Role,
  ) {
    return this.productsService.create(dto, userId, role);
  }

  @Roles(Role.OWNER)
  @Patch(':id')
  @ApiOperation({
    summary: 'Ubah atau nonaktifkan barang (Owner; barang tidak dihapus)',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID barang',
  })
  @ApiOkResponse({
    description: 'Data barang berhasil diperbarui',
    schema: {
      example: {
        data: {
          ...PRODUCT_EXAMPLE,
          isActive: false,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'UUID atau payload tidak valid (stockQuantity dan initialStock ditolak)',
    schema: {
      example: {
        message: 'property stockQuantity should not exist',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Hanya Owner yang dapat mengubah atau menonaktifkan barang',
    schema: {
      example: {
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: 'FORBIDDEN',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Barang atau kategori tidak ditemukan',
    schema: {
      example: {
        message: 'Barang tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  @ApiConflictResponse({
    description: 'Kode barang sudah terdaftar',
    schema: {
      example: {
        message: 'Kode barang sudah terdaftar',
        code: 'CODE_ALREADY_EXISTS',
      },
    },
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser('role') role: Role,
  ) {
    return this.productsService.update(id, dto, role);
  }
}
