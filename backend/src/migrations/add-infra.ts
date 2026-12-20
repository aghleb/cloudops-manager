import { MigrationInterface, QueryRunner } from "typeorm";

// ADAPT: "projects" and "environments" must match the real table names.
// Check: Get-Content backend/src/migrations/initial.ts | Select-String "CREATE TABLE"
export class AddInfra1797638400000 implements MigrationInterface {
  name = "AddInfra1797638400000";

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "servers" (
      "id" SERIAL PRIMARY KEY,
      "name" character varying NOT NULL,
      "provider" character varying NOT NULL,
      "region" character varying NOT NULL,
      "cpu" integer NOT NULL,
      "ram" integer NOT NULL,
      "storage" integer NOT NULL,
      "ip" character varying NOT NULL,
      "status" character varying NOT NULL DEFAULT 'running',
      "projectId" integer REFERENCES "projects"("id") ON DELETE SET NULL,
      "createdAt" TIMESTAMP NOT NULL DEFAULT now()
    )`);
    await q.query(`CREATE TABLE "applications" (
      "id" SERIAL PRIMARY KEY,
      "name" character varying NOT NULL,
      "version" character varying NOT NULL,
      "status" character varying NOT NULL DEFAULT 'running',
      "serverId" integer NOT NULL REFERENCES "servers"("id") ON DELETE CASCADE,
      "environmentId" integer REFERENCES "environments"("id") ON DELETE SET NULL
    )`);
    await q.query(`CREATE TABLE "metrics" (
      "id" SERIAL PRIMARY KEY,
      "cpuUsage" double precision NOT NULL,
      "ramUsage" double precision NOT NULL,
      "isUp" boolean NOT NULL DEFAULT true,
      "timestamp" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "serverId" integer NOT NULL REFERENCES "servers"("id") ON DELETE CASCADE
    )`);
    await q.query(`CREATE INDEX "IDX_metrics_server_time" ON "metrics" ("serverId", "timestamp")`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "metrics"`);
    await q.query(`DROP TABLE "applications"`);
    await q.query(`DROP TABLE "servers"`);
  }
}