import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAlerting1797724800000 implements MigrationInterface {
  name = 'AddAlerting1797724800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE metric_type AS ENUM ('cpu', 'ram');
      CREATE TYPE alert_severity AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
      CREATE TYPE alert_status AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

      CREATE TABLE alert_rules (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "metricType" metric_type NOT NULL,
        threshold double precision NOT NULL CHECK (threshold > 0 AND threshold <= 100),
        severity alert_severity NOT NULL,
        enabled boolean NOT NULL DEFAULT true,
        "serverId" uuid NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT alert_rule_unique UNIQUE ("serverId", "metricType", threshold)
      );

      CREATE TABLE alerts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        message text NOT NULL,
        severity alert_severity NOT NULL,
        status alert_status NOT NULL DEFAULT 'OPEN',
        "metricType" metric_type NOT NULL,
        threshold double precision NOT NULL,
        value double precision NOT NULL,
        "ruleId" uuid REFERENCES alert_rules(id) ON DELETE SET NULL,
        "serverId" uuid NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "acknowledgedAt" timestamptz,
        "acknowledgedBy" varchar(80),
        "resolvedAt" timestamptz,
        "resolvedBy" varchar(80)
      );
      CREATE INDEX alerts_by_status_date ON alerts (status, "createdAt" DESC);
      CREATE INDEX alerts_by_server ON alerts ("serverId");
      -- Garantit en base qu’une règle n’a jamais deux alertes actives en même temps (pas de doublons).
      CREATE UNIQUE INDEX alert_one_active_per_rule ON alerts ("ruleId")
        WHERE status IN ('OPEN', 'ACKNOWLEDGED');
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE alerts, alert_rules;
      DROP TYPE alert_status, alert_severity, metric_type;
    `);
  }
}
