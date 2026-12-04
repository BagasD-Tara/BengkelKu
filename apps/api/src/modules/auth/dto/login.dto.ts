import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'owner@bengkelku.id',
    description: 'Email akun pengguna',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsEmail()
  email!: string;

  @ApiProperty({
    example: 'Password123!',
    description: 'Kata sandi akun pengguna',
  })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

