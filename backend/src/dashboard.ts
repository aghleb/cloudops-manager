import { Controller, Get, Injectable, Query, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SessionGuard } from './auth';
import { ServerStatus } from './infra';
import { DashboardFilters } from './infra.dto';
import { MonitoringService } from './monitoring';

const round = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined ? null : Math.round(value * 10 ** digits) / 10 ** digits;
const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

@Injectable()
export class DashboardService {
  constructor(private readonly data: DataSource, private readonly monitoring: MonitoringService) {}

  async build({ projectId, provider }: DashboardFilters) {
    const params = [projectId ?? null, provider ?? null];
    // Prédicat commun : restreint chaque requête aux serveurs du projet / fournisseur demandé.
    const scope = `($1::uuid IS NULL OR s."projectId" = $1::uuid) AND ($2::text IS NULL OR lower(s.provider) = lower($2::text))`;

    const [servers, [projects], applications, active, fleet, recent, providers] = await Promise.all([
      this.monitoring.overview({ projectId, provider }),
      this.data.query(`SELECT count(*)::int AS count FROM projects p WHERE ($1::uuid IS NULL OR p.id = $1::uuid)`, [params[0]]),
      this.data.query(`
        SELECT a.status, count(*)::int AS count FROM applications a JOIN servers s ON s.id = a."serverId"
        WHERE ${scope} GROUP BY a.status`, params),
      this.data.query(`
        SELECT al.status, al.severity, count(*)::int AS count FROM alerts al JOIN servers s ON s.id = al."serverId"
        WHERE al.status IN ('OPEN', 'ACKNOWLEDGED') AND ${scope} GROUP BY al.status, al.severity`, params),
      this.data.query(`
        SELECT to_timestamp((floor(extract(epoch FROM m."timestamp") / 60) * 60)::float8) AS "timestamp",
               (avg(m."cpuUsage") FILTER (WHERE m."isUp"))::float8 AS "cpuUsage",
               (avg(m."ramUsage") FILTER (WHERE m."isUp"))::float8 AS "ramUsage"
        FROM metrics m JOIN servers s ON s.id = m."serverId"
        WHERE m."timestamp" >= now() - interval '1 hour' AND ${scope}
        GROUP BY 1 ORDER BY 1`, params),
      this.data.query(`
        SELECT al.id, al.message, al.severity, al.status, al."createdAt", s.id AS "serverId", s.name AS "serverName"
        FROM alerts al JOIN servers s ON s.id = al."serverId" WHERE ${scope}
        ORDER BY al."createdAt" DESC, al.id LIMIT 5`, params),
      this.data.query(`SELECT DISTINCT provider FROM servers ORDER BY provider`),
    ]);

    const count = (status: string) => servers.filter((server) => server.status === status).length;
    const appCount = (status: string) => (applications.find((row: { status: string }) => row.status === status)?.count as number) ?? 0;
    const alertTotal = (predicate: (row: { status: string; severity: string }) => boolean) =>
      active.filter(predicate).reduce((sum: number, row: { count: number }) => sum + row.count, 0) as number;

    const up = servers.filter((server) => server.latest?.isUp);
    const withAvailability = servers.map((server) => server.availability24h).filter((value): value is number => value !== null);
    const severities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

    const byProvider = new Map<string, number>();
    for (const server of servers) byProvider.set(server.provider, (byProvider.get(server.provider) ?? 0) + 1);

    return {
      generatedAt: new Date(),
      filters: { projectId: projectId ?? null, provider: provider ?? null },
      counters: {
        projects: projects.count as number,
        servers: {
          total: servers.length,
          running: count(ServerStatus.Running), stopped: count(ServerStatus.Stopped), maintenance: count(ServerStatus.Maintenance),
        },
        applications: {
          total: appCount('running') + appCount('stopped') + appCount('error'),
          running: appCount('running'), stopped: appCount('stopped'), error: appCount('error'),
        },
        alerts: {
          active: alertTotal(() => true),
          open: alertTotal((row) => row.status === 'OPEN'),
          acknowledged: alertTotal((row) => row.status === 'ACKNOWLEDGED'),
          critical: alertTotal((row) => row.severity === 'CRITICAL'),
        },
      },
      indicators: {
        avgCpu: round(average(up.map((server) => server.latest!.cpuUsage!))),
        avgRam: round(average(up.map((server) => server.latest!.ramUsage!))),
        availability24h: round(average(withAvailability), 2),
        serversDown: servers.filter((server) => server.latest && !server.latest.isUp).length,
      },
      charts: {
        fleet: fleet.map((point: Record<string, unknown>) => ({
          timestamp: point.timestamp, cpuUsage: round(point.cpuUsage as number | null), ramUsage: round(point.ramUsage as number | null),
        })),
        alertsBySeverity: severities.map((severity) => ({ severity, count: alertTotal((row) => row.severity === severity) })),
        serversByProvider: [...byProvider].map(([name, total]) => ({ provider: name, count: total })).sort((a, b) => b.count - a.count || a.provider.localeCompare(b.provider)),
        topCpu: up.slice().sort((a, b) => b.latest!.cpuUsage! - a.latest!.cpuUsage!).slice(0, 5)
          .map((server) => ({ id: server.id, name: server.name, cpuUsage: server.latest!.cpuUsage, ramUsage: server.latest!.ramUsage })),
      },
      recentAlerts: recent,
      providers: providers.map((row: { provider: string }) => row.provider),
    };
  }
}

@Controller('dashboard')
@UseGuards(SessionGuard)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  get(@Query() filters: DashboardFilters) { return this.dashboard.build(filters); }
}
