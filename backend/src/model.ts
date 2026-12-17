import {
  Column, CreateDateColumn, Entity, JoinTable, ManyToMany, ManyToOne,
  OneToMany, PrimaryGeneratedColumn, Unique,
} from 'typeorm';

export enum Role {
  Admin = 'ADMIN',
  DevOps = 'DEVOPS',
  Viewer = 'VIEWER',
}

export enum EnvironmentType {
  Dev = 'dev',
  Staging = 'staging',
  Prod = 'prod',
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 254, unique: true }) email!: string;
  @Column({ length: 80 }) fullName!: string;
  @Column({ select: false }) passwordHash!: string;
  @Column({ type: 'enum', enum: Role, enumName: 'user_role' }) role!: Role;
  @Column({ default: false, select: false }) bootstrap!: boolean;
}

@Entity('teams')
export class Team {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 80, unique: true }) name!: string;

  @ManyToMany(() => User)
  @JoinTable({ name: 'team_members', joinColumn: { name: 'team_id' }, inverseJoinColumn: { name: 'user_id' } })
  members!: User[];
}

@Entity('projects')
export class Project {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 100 }) name!: string;
  @Column({ type: 'text', default: '' }) description!: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;

  @ManyToMany(() => Team)
  @JoinTable({ name: 'project_teams', joinColumn: { name: 'project_id' }, inverseJoinColumn: { name: 'team_id' } })
  teams!: Team[];

  @OneToMany(() => Environment, (environment) => environment.project)
  environments!: Environment[];
}

@Entity('environments')
@Unique('environment_by_project', ['project', 'type'])
export class Environment {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'enum', enum: EnvironmentType, enumName: 'environment_type' }) type!: EnvironmentType;
  @ManyToOne(() => Project, (project) => project.environments, { nullable: false, onDelete: 'CASCADE' })
  project!: Project;
}
