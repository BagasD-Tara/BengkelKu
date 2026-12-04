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
import { CreateUserDto } from './dto/create-user.dto';
import { QueryUserDto } from './dto/query-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Roles(Role.OWNER)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Daftar pegawai (Owner)' })
  @ApiOkResponse({
    description: 'Daftar pegawai dengan paginasi (tanpa passwordHash)',
    schema: {
      example: {
        data: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Budi Santoso',
            email: 'budi@bengkelku.id',
            role: 'KASIR',
            isActive: true,
            createdAt: '2026-11-21T03:20:00.000Z',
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
    description: 'Query parameter tidak valid',
    schema: {
      example: {
        message: 'isActive must be a boolean value',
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
    description: 'Hanya Owner yang dapat mengakses endpoint ini',
    schema: {
      example: {
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: 'FORBIDDEN',
      },
    },
  })
  findAll(@Query() query: QueryUserDto) {
    return this.usersService.findAll(query);
  }

  @Post()
  @ApiOperation({ summary: 'Buat akun Kasir baru (Owner)' })
  @ApiCreatedResponse({
    description: 'Akun Kasir berhasil dibuat (role selalu KASIR)',
    schema: {
      example: {
        data: {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Budi Santoso',
          email: 'budi@bengkelku.id',
          role: 'KASIR',
          isActive: true,
          createdAt: '2026-11-21T03:20:00.000Z',
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Payload tidak valid atau mengandung field terlarang (mis. role)',
    schema: {
      example: {
        message: 'password must be longer than or equal to 8 characters',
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
    description: 'Hanya Owner yang dapat membuat akun pegawai',
    schema: {
      example: {
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: 'FORBIDDEN',
      },
    },
  })
  @ApiConflictResponse({
    description: 'Email sudah terdaftar',
    schema: {
      example: {
        message: 'Email sudah terdaftar',
        code: 'EMAIL_ALREADY_EXISTS',
      },
    },
  })
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Ubah nama, reset sandi, atau nonaktifkan pegawai (Owner)' })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID pegawai',
  })
  @ApiOkResponse({
    description: 'Data pegawai berhasil diperbarui',
    schema: {
      example: {
        data: {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Budi Santoso',
          email: 'budi@bengkelku.id',
          role: 'KASIR',
          isActive: false,
          createdAt: '2026-11-21T03:20:00.000Z',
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
    description: 'Peran bukan Owner atau Owner mencoba menonaktifkan akun sendiri',
    schema: {
      example: {
        message: 'Owner tidak dapat menonaktifkan akun dirinya sendiri',
        code: 'FORBIDDEN',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Pegawai tidak ditemukan',
    schema: {
      example: {
        message: 'Pegawai tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    return this.usersService.update(id, dto, currentUserId);
  }
}
