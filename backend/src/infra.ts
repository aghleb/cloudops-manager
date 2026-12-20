import {
  Column, CreateDateColumn, Entity, Index, JoinColumn,
  ManyToOne, OneToMany, PrimaryGeneratedColumn,
} from "typeorm";
import { Environment, Project } from "./model"; // ADAPT: exact class names in model.ts

@Entity("servers")
export class Server {
  @PrimaryGeneratedColumn() id!: number;
  @Column() name!: string;
  @Column() provider!: string;
  @Column() region!: string;
  @Column("int") cpu!: number;
  @Column("int") ram!: number; // GB
  @Column("int") storage!: number; // GB
  @Column() ip!: string;
  @Column({ default: "running" }) status!: string;

  @Column({ type: "int", nullable: true }) projectId!: number | null;
  @ManyToOne(() => Project, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "projectId" })
  project?: Project | null;

  @OneToMany(() => Application, (a) => a.server) applications?: Application[];
  @CreateDateColumn() createdAt!: Date;
}

@Entity("applications")
export class Application {
  @PrimaryGeneratedColumn() id!: number;
  @Column() name!: string;
  @Column() version!: string;
  @Column({ default: "running" }) status!: string;

  @Column("int") serverId!: number;
  @ManyToOne(() => Server, (s) => s.applications, { onDelete: "CASCADE" })
  @JoinColumn({ name: "serverId" })
  server?: Server;

  @Column({ type: "int", nullable: true }) environmentId!: number | null;
  @ManyToOne(() => Environment, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "environmentId" })
  environment?: Environment | null;
}

@Entity("metrics")
@Index(["serverId", "timestamp"])
export class Metric {
  @PrimaryGeneratedColumn() id!: number;
  @Column("float") cpuUsage!: number;
  @Column("float") ramUsage!: number;
  @Column({ default: true }) isUp!: boolean;
  @Column({ type: "timestamptz", default: () => "now()" }) timestamp!: Date;

  @Column("int") serverId!: number;
  @ManyToOne(() => Server, { onDelete: "CASCADE" })
  @JoinColumn({ name: "serverId" })
  server?: Server;
}