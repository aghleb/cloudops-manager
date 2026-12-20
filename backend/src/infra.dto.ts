import { IsIn, IsInt, IsIP, IsOptional, IsString, Length, Max, Min } from "class-validator";

export const SERVER_STATUS = ["running", "stopped", "maintenance"] as const;
export const APP_STATUS = ["running", "stopped", "error"] as const;

export class ServerDto {
  @IsString() @Length(1, 100) name!: string;
  @IsString() @Length(1, 60) provider!: string;
  @IsString() @Length(1, 60) region!: string;
  @IsInt() @Min(1) @Max(1024) cpu!: number;
  @IsInt() @Min(1) @Max(65536) ram!: number;
  @IsInt() @Min(1) @Max(1000000) storage!: number;
  @IsIP() ip!: string;
  @IsIn(SERVER_STATUS) status!: string;
  @IsOptional() @IsInt() projectId?: number | null;
}

export class ApplicationDto {
  @IsString() @Length(1, 100) name!: string;
  @IsString() @Length(1, 30) version!: string;
  @IsIn(APP_STATUS) status!: string;
  @IsOptional() @IsInt() environmentId?: number | null;
}