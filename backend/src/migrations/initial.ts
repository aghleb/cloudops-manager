import { MigrationInterface, QueryRunner } from 'typeorm';

export class Initial1760000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TYPE user_role AS ENUM ('ADMIN', 'DEVOPS', 'VIEWER');
      CREATE TYPE environment_type AS ENUM ('dev', 'staging', 'prod');

      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(254) NOT NULL UNIQUE,
        "fullName" varchar(80) NOT NULL,
        "passwordHash" varchar NOT NULL,
        role user_role NOT NULL,
        bootstrap boolean NOT NULL DEFAULT false
      );
      CREATE UNIQUE INDEX one_bootstrap_admin ON users (bootstrap) WHERE bootstrap;

      CREATE TABLE teams (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(80) NOT NULL UNIQUE
      );
      CREATE TABLE projects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(100) NOT NULL,
        description text NOT NULL DEFAULT '',
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE environments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        type environment_type NOT NULL,
        "projectId" uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        CONSTRAINT environment_by_project UNIQUE ("projectId", type)
      );
      CREATE TABLE team_members (
        team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
        user_id uuid REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (team_id, user_id)
      );
      CREATE TABLE project_teams (
        project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
        team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
        PRIMARY KEY (project_id, team_id)
      );
      CREATE INDEX project_teams_by_team ON project_teams (team_id);
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DROP TABLE project_teams, team_members, environments, projects, teams, users;
      DROP TYPE environment_type, user_role;
    `);
  }
}
