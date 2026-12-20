import { Type } from 'class-transformer';
import {
  IsBoolean, IsEnum, IsIn, IsInt, IsIP, IsNumber, IsOptional, IsString, IsUUID,
  Length, Max, MaxLength, Min,
} from 'class-validator';
import { Trim } from './dto';
import { ApplicationStatus, MetricType, ServerStatus, Severity } from './infra';
import { EnvironmentType } from './model';

const percent = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 };

export class ServerInput {
  @Trim() @IsString() @Length(1, 100) name!: string;
  @Trim() @IsString() @Length(1, 60) provider!: string;
  @Trim() @IsString() @Length(1, 60) region!: string;
  @IsInt() @Min(1) @Max(1024) cpu!: number;
  @IsInt() @Min(1) @Max(65536) ram!: number;
  @IsInt() @Min(1) @Max(1_000_000) storage!: number;
  @Trim() @IsIP() ip!: string;
  @IsEnum(ServerStatus) status!: ServerStatus;
  // Absent : inchangé. null : détacher le serveur de son projet.
  @IsOptional() @IsUUID('4') projectId?: string | null;
}

export class ServerFilters {
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(60) provider?: string;
  @IsOptional() @IsEnum(ServerStatus) status?: ServerStatus;
  @IsOptional() @IsUUID('4') projectId?: string;
}

export class ApplicationInput {
  @Trim() @IsString() @Length(1, 100) name!: string;
  @Trim() @IsString() @Length(1, 30) version!: string;
  @IsEnum(ApplicationStatus) status!: ApplicationStatus;
  // Absent : inchangé. null : retirer l’environnement.
  @IsOptional() @IsUUID('4') environmentId?: string | null;
}

export class ApplicationFilters {
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID('4') serverId?: string;
  @IsOptional() @IsEnum(ApplicationStatus) status?: ApplicationStatus;
  @IsOptional() @IsEnum(EnvironmentType) environment?: EnvironmentType;
}

export class MetricInput {
  @IsNumber(percent) @Min(0) @Max(100) cpuUsage!: number;
  @IsNumber(percent) @Min(0) @Max(100) ramUsage!: number;
  @IsBoolean() isUp!: boolean;
}

export const METRIC_RANGES = ['15m', '1h', '6h', '24h'] as const;
export type MetricRange = (typeof METRIC_RANGES)[number];

export class MetricQuery {
  @IsOptional() @IsIn(METRIC_RANGES) range?: MetricRange;
}

export class AlertRuleInput {
  @IsEnum(MetricType) metricType!: MetricType;
  @IsNumber(percent) @Min(1) @Max(100) threshold!: number;
  @IsEnum(Severity) severity!: Severity;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class CreateAlertRuleInput extends AlertRuleInput {
  @IsUUID('4') serverId!: string;
}

export class AlertRuleFilters {
  @IsOptional() @IsUUID('4') serverId?: string;
}

export const ALERT_STATUS_FILTERS = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'ACTIVE'] as const;

export class AlertFilters {
  // ACTIVE regroupe OPEN et ACKNOWLEDGED (incidents non résolus).
  @IsOptional() @IsIn(ALERT_STATUS_FILTERS) status?: (typeof ALERT_STATUS_FILTERS)[number];
  @IsOptional() @IsEnum(Severity) severity?: Severity;
  @IsOptional() @IsUUID('4') serverId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

export class DashboardFilters {
  @IsOptional() @IsUUID('4') projectId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(60) provider?: string;
}
