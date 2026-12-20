import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne,
  OneToMany, PrimaryGeneratedColumn, Unique,
} from 'typeorm';
import { Environment, Project } from './model';

export enum ServerStatus {
  Running = 'running',
  Stopped = 'stopped',
  Maintenance = 'maintenance',
}

export enum ApplicationStatus {
  Running = 'running',
  Stopped = 'stopped',
  Error = 'error',
}

export enum MetricType {
  Cpu = 'cpu',
  Ram = 'ram',
}

export enum Severity {
  Low = 'LOW',
  Medium = 'MEDIUM',
  High = 'HIGH',
  Critical = 'CRITICAL',
}

export enum AlertStatus {
  Open = 'OPEN',
  Acknowledged = 'ACKNOWLEDGED',
  Resolved = 'RESOLVED',
}

@Entity('servers')
export class Server {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 100 }) name!: string;
  @Column({ length: 60 }) provider!: string;
  @Column({ length: 60 }) region!: string;
  @Column({ type: 'int' }) cpu!: number;
  @Column({ type: 'int' }) ram!: number; // Go
  @Column({ type: 'int' }) storage!: number; // Go
  @Column({ length: 45 }) ip!: string;
  @Column({ type: 'enum', enum: ServerStatus, enumName: 'server_status', default: ServerStatus.Running })
  status!: ServerStatus;

  @Column({ type: 'uuid', nullable: true }) projectId!: string | null;
  @ManyToOne(() => Project, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'projectId' })
  project?: Project | null;

  @OneToMany(() => Application, (application) => application.server) applications?: Application[];
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}

@Entity('applications')
@Unique('application_by_server', ['serverId', 'name'])
export class Application {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 100 }) name!: string;
  @Column({ length: 30 }) version!: string;
  @Column({ type: 'enum', enum: ApplicationStatus, enumName: 'application_status', default: ApplicationStatus.Running })
  status!: ApplicationStatus;

  @Column({ type: 'uuid' }) serverId!: string;
  @ManyToOne(() => Server, (server) => server.applications, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'serverId' })
  server?: Server;

  @Column({ type: 'uuid', nullable: true }) environmentId!: string | null;
  @ManyToOne(() => Environment, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'environmentId' })
  environment?: Environment | null;

  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}

@Entity('metrics')
@Index('metrics_by_server_time', ['serverId', 'timestamp'])
export class Metric {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ type: 'double precision' }) cpuUsage!: number; // %
  @Column({ type: 'double precision' }) ramUsage!: number; // %
  @Column({ type: 'boolean', default: true }) isUp!: boolean;
  @Column({ type: 'timestamptz', default: () => 'now()' }) timestamp!: Date;

  @Column({ type: 'uuid' }) serverId!: string;
  @ManyToOne(() => Server, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'serverId' })
  server?: Server;
}

@Entity('alert_rules')
@Unique('alert_rule_unique', ['serverId', 'metricType', 'threshold'])
export class AlertRule {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'enum', enum: MetricType, enumName: 'metric_type' }) metricType!: MetricType;
  @Column({ type: 'double precision' }) threshold!: number; // % (l’alerte se déclenche au-dessus)
  @Column({ type: 'enum', enum: Severity, enumName: 'alert_severity' }) severity!: Severity;
  @Column({ type: 'boolean', default: true }) enabled!: boolean;

  @Column({ type: 'uuid' }) serverId!: string;
  @ManyToOne(() => Server, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'serverId' })
  server?: Server;

  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}

@Entity('alerts')
export class Alert {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'text' }) message!: string;
  @Column({ type: 'enum', enum: Severity, enumName: 'alert_severity' }) severity!: Severity;
  @Column({ type: 'enum', enum: AlertStatus, enumName: 'alert_status', default: AlertStatus.Open }) status!: AlertStatus;

  // Valeurs figées au déclenchement : l’historique reste lisible même si la règle est supprimée.
  @Column({ type: 'enum', enum: MetricType, enumName: 'metric_type' }) metricType!: MetricType;
  @Column({ type: 'double precision' }) threshold!: number;
  @Column({ type: 'double precision' }) value!: number;

  @Column({ type: 'uuid', nullable: true }) ruleId!: string | null;
  @ManyToOne(() => AlertRule, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'ruleId' })
  rule?: AlertRule | null;

  @Column({ type: 'uuid' }) serverId!: string;
  @ManyToOne(() => Server, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'serverId' })
  server?: Server;

  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
  @Column({ type: 'timestamptz', nullable: true }) acknowledgedAt!: Date | null;
  @Column({ type: 'varchar', length: 80, nullable: true }) acknowledgedBy!: string | null;
  @Column({ type: 'timestamptz', nullable: true }) resolvedAt!: Date | null;
  @Column({ type: 'varchar', length: 80, nullable: true }) resolvedBy!: string | null;
}
