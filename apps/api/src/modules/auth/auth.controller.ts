import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login pengguna (Owner / Kasir)' })
  @ApiOkResponse({
    description: 'Login berhasil, mengembalikan accessToken JWT dan profil user',
    schema: {
      example: {
        data: {
          accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Owner BengkelKu',
            email: 'owner@bengkelku.id',
            role: 'OWNER',
            isActive: true,
            createdAt: '2026-11-21T03:16:24.000Z',
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Payload login tidak valid',
    schema: {
      example: {
        message: 'email must be an email',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Email atau kata sandi salah',
    schema: {
      example: {
        message: 'Email atau kata sandi salah',
        code: 'INVALID_CREDENTIALS',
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
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @ApiBearerAuth()
  @Roles(Role.OWNER, Role.KASIR)
  @Get('me')
  @ApiOperation({ summary: 'Ambil profil pengguna yang sedang login' })
  @ApiOkResponse({
    description: 'Profil pengguna saat ini tanpa passwordHash',
    schema: {
      example: {
        data: {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Owner BengkelKu',
          email: 'owner@bengkelku.id',
          role: 'OWNER',
          isActive: true,
          createdAt: '2026-11-21T03:16:24.000Z',
        },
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
  me(@CurrentUser('id') userId: string) {
    return this.authService.getProfile(userId);
  }
}
