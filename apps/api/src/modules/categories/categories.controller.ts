import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { Roles } from '../../common/decorators/roles.decorator';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('Categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Roles(Role.OWNER, Role.KASIR)
  @Get()
  @ApiOperation({ summary: 'Daftar kategori barang' })
  @ApiOkResponse({
    description: 'Daftar kategori diurutkan berdasarkan nama',
    schema: {
      example: {
        data: [
          {
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Oli & Pelumas',
            description: 'Berbagai jenis oli mesin dan gardan',
          },
        ],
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
  findAll() {
    return this.categoriesService.findAll();
  }

  @Roles(Role.OWNER)
  @Post()
  @ApiOperation({ summary: 'Tambah kategori (Owner)' })
  @ApiCreatedResponse({
    description: 'Kategori berhasil dibuat',
    schema: {
      example: {
        data: {
          id: '33333333-3333-4333-8333-333333333333',
          name: 'Oli & Pelumas',
          description: 'Berbagai jenis oli mesin dan gardan',
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Payload tidak valid',
    schema: {
      example: {
        message: 'name should not be empty',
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
    description: 'Hanya Owner yang dapat menambah kategori',
    schema: {
      example: {
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: 'FORBIDDEN',
      },
    },
  })
  @ApiConflictResponse({
    description: 'Nama kategori sudah terdaftar',
    schema: {
      example: {
        message: 'Nama kategori sudah terdaftar',
        code: 'CATEGORY_NAME_EXISTS',
      },
    },
  })
  create(@Body() dto: CreateCategoryDto) {
    return this.categoriesService.create(dto);
  }

  @Roles(Role.OWNER)
  @Patch(':id')
  @ApiOperation({ summary: 'Ubah kategori (Owner)' })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID kategori',
  })
  @ApiOkResponse({
    description: 'Kategori berhasil diperbarui',
    schema: {
      example: {
        data: {
          id: '33333333-3333-4333-8333-333333333333',
          name: 'Oli Mesin',
          description: 'Oli mesin motor dan mobil',
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'UUID atau payload tidak valid',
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
  @ApiForbiddenResponse({
    description: 'Hanya Owner yang dapat mengubah kategori',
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
    description: 'Nama kategori sudah terdaftar',
    schema: {
      example: {
        message: 'Nama kategori sudah terdaftar',
        code: 'CATEGORY_NAME_EXISTS',
      },
    },
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(id, dto);
  }

  @Roles(Role.OWNER)
  @Delete(':id')
  @ApiOperation({ summary: 'Hapus kategori (Owner, ditolak jika dipakai)' })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID kategori',
  })
  @ApiOkResponse({
    description: 'Kategori berhasil dihapus',
    schema: {
      example: {
        data: {
          id: '33333333-3333-4333-8333-333333333333',
          deleted: true,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'UUID kategori tidak valid',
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
  @ApiForbiddenResponse({
    description: 'Hanya Owner yang dapat menghapus kategori',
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
    description: 'Kategori masih digunakan oleh barang (aktif maupun nonaktif)',
    schema: {
      example: {
        message: 'Kategori tidak dapat dihapus karena masih digunakan oleh barang',
        code: 'CATEGORY_IN_USE',
      },
    },
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.categoriesService.remove(id);
  }
}
