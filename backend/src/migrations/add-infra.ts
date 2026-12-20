import { MigrationInterface, QueryRunner } from 'typeorm';

// Serveurs, applications et mesures. Les clés étrangères vers projects/environments sont en uuid,
// comme les tables créées par la migration initiale.
export class AddInfra1797638400000 implements MigrationInterface {
  name = 'AddInfra1797638400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE server_status AS ENUM ('running', 'stopped', 'maintenance');
      CREATE TYPE application_status AS ENUM ('running', 'stopped', 'error');

      CREATE TABLE servers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(100) NOT NULL,
        provider varchar(60) NOT NULL,
        region varchar(60) NOT NULL,
        cpu integer NOT NULL CHECK (cpu > 0),
        ram integer NOT NULL CHECK (ram > 0),
        storage integer NOT NULL CHECK (storage > 0),
        ip varchar(45) NOT NULL,
        status server_status NOT NULL DEFAULT 'running',
        "projectId" uuid REFERENCES projects(id) ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX servers_by_project ON servers ("projectId");

      CREATE TABLE applications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(100) NOT NULL,
        version varchar(30) NOT NULL,
        status application_status NOT NULL DEFAULT 'running',
        "serverId" uuid NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
        "environmentId" uuid REFERENCES environments(id) ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT application_by_server UNIQUE ("serverId", name)
      );
      CREATE INDEX applications_by_environment ON applications ("environmentId");

      CREATE TABLE metrics (
        id SERIAL PRIMARY KEY,
        "cpuUsage" double precision NOT NULL CHECK ("cpuUsage" BETWEEN 0 AND 100),
        "ramUsage" double precision NOT NULL CHECK ("ramUsage" BETWEEN 0 AND 100),
        "isUp" boolean NOT NULL DEFAULT true,
        "timestamp" timestamptz NOT NULL DEFAULT now(),
        "serverId" uuid NOT NULL REFERENCES servers(id) ON DELETE CASCADE
      );
      CREATE INDEX metrics_by_server_time ON metrics ("serverId", "timestamp");
      CREATE INDEX metrics_by_time ON metrics ("timestamp");
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE metrics, applications, servers;
      DROP TYPE application_status, server_status;
    `);
  }
}
