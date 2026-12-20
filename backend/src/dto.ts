import { Transform } from 'class-transformer';
import {
  ArrayMinSize, ArrayUnique, IsArray, IsEmail, IsEnum, IsOptional,
  IsString, IsUUID, Length, MaxLength,
} from 'class-validator';
import { EnvironmentType, Role } from './model';

export function Trim() {
  return Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
}

export class LoginInput {
  @Trim() @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(1, 128) password!: string;
}

export class CreateUserInput extends LoginInput {
  @Trim() @IsString() @Length(1, 80) fullName!: string;
  @Length(12, 128) declare password: string;
  @IsEnum(Role) role!: Role;
}

export class ChangeRoleInput {
  @IsEnum(Role) role!: Role;
}

export class TeamInput {
  @Trim() @IsString() @Length(1, 80) name!: string;
  @IsArray() @ArrayUnique() @IsUUID('4', { each: true }) memberIds!: string[];
}

export class ProjectInput {
  @Trim() @IsString() @Length(1, 100) name!: string;
  @Trim() @IsString() @MaxLength(2000) description!: string;
  @IsArray() @ArrayUnique() @IsUUID('4', { each: true }) teamIds!: string[];
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsEnum(EnvironmentType, { each: true })
  environments!: EnvironmentType[];
}

export class ProjectFilters {
  @IsOptional() @Trim() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID('4') teamId?: string;
  @IsOptional() @IsEnum(EnvironmentType) environment?: EnvironmentType;
}

export class UpdateProfileInput {
  @IsOptional() @Trim() @IsString() @Length(1, 80) fullName?: string;
  @IsOptional() @IsString() @Length(1, 128) currentPassword?: string;
  @IsOptional() @IsString() @Length(12, 128) newPassword?: string;
}
