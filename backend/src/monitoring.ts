import {
  Body, Controller, Get, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit,
  Param, ParseUUIDPipe, Post, Query, UseGuards,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SessionGuard, StaffOnly } from './auth';
import { AlertsService, Sample } from './alerts';
import { Metric, Server, ServerStatus } from './infra';
import { DashboardFilters, MetricInput, MetricQuery, MetricRange } from './infra.dto';

const RANGE_SECONDS: Record<MetricRange, number> = { '15m': 900, '1h': 3600, '6h': 21_600, '24h': 86_400 };
const TARGET_POINTS = 120;
const JOB_NAME = 'metrics-simulator';

function integerFromEnv(name: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

const round = (value: number | null | undefined, digits = 2) =>
  value === null || value === undefined ? null : Math.round(value * 10 ** digits) / 10 ** digits;
const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

function gaussian() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

/** Charge « de fond » d’un serveur (marche aléatoire qui revient vers une valeur moyenne). */
export interface Load { cpu: number; ram: number }

export function initialLoad(): Load {
  return { cpu: 25 + Math.random() * 35, ram: 35 + Math.random() * 35 };
}

export function nextLoad(previous: Load): Load {
  return {
    cpu: clamp(previous.cpu + (40 - previous.cpu) * 0.1 + gaussian() * 5, 2, 95),
    ram: clamp(previous.ram + (55 - previous.ram) * 0.05 + gaussian() * 1.5, 10, 95),
  };
}

/** Mesure simulée : charge de fond, pics de CPU occasionnels et pannes rares. */
export function sampleFrom(load: Load): Pick<Sample, 'cpuUsage' | 'ramUsage' | 'isUp'> {
  if (Math.random() < 0.005) return { cpuUsage: 0, ramUsage: 0, isUp: false };
  const spike = Math.random() < 0.03 ? 25 + Math.random() * 40 : 0;
  return {
    cpuUsage: round(clamp(load.cpu + spike))!,
    ramUsage: round(clamp(load.ram + (spike ? Math.random() * 10 : 0)))!,
    isUp: true,
  };
}

export interface OverviewFilters { projectId?: string; provider?: string }

@Injectable()
export class MonitoringService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(MonitoringService.name);
  private readonly loads = new Map<string, Load>();
  private readonly intervalSeconds = integerFromEnv('METRICS_INTERVAL_SECONDS', 10, 1, 3600);
  private readonly retentionHours = integerFromEnv('METRICS_RETENTION_HOURS', 48, 1, 24 * 30);
  private busy = false;
  private lastPurge = 0;

  constructor(
    private readonly data: DataSource,
    private readonly scheduler: SchedulerRegistry,
    private readonly alerts: AlertsService,
    @InjectRepository(Server) private readonly servers: Repository<Server>,
    @InjectRepository(Metric) private readonly metrics: Repository<Metric>,
  ) {}

  onModuleInit() {
    if (process.env.METRICS_SIMULATOR === 'false') {
      this.log.warn('Simulateur de mesures désactivé (METRICS_SIMULATOR=false).');
      return;
    }
    this.scheduler.addInterval(JOB_NAME, setInterval(() => void this.tick(), this.intervalSeconds * 1000));
    this.log.log(`Simulateur de mesures actif (toutes les ${this.intervalSeconds} s, conservation ${this.retentionHours} h).`);
  }

  onModuleDestroy() {
    if (this.scheduler.doesExist('interval', JOB_NAME)) this.scheduler.deleteInterval(JOB_NAME);
  }

  // --- Simulateur ----------------------------------------------------------------------------

  async tick() {
    if (this.busy) return; // un cycle lent ne doit jamais se chevaucher avec le suivant
    this.busy = true;
    try {
      const servers = await this.servers.find({ select: { id: true, status: true } });
      const known = new Set(servers.map(({ id }) => id));
      for (const id of this.loads.keys()) if (!known.has(id)) this.loads.delete(id);

      const samples: Sample[] = [];
      for (const { id, status } of servers) {
        if (status === ServerStatus.Maintenance) continue; // pas de mesure pendant une maintenance
        if (status === ServerStatus.Stopped) {
          samples.push({ serverId: id, cpuUsage: 0, ramUsage: 0, isUp: false });
          continue;
        }
        const load = nextLoad(this.loads.get(id) ?? initialLoad());
        this.loads.set(id, load);
        samples.push({ serverId: id, ...sampleFrom(load) });
      }
      await this.record(samples);
      await this.purgeIfDue();
    } catch (error) {
      this.log.error(`Cycle de simulation en échec : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.busy = false;
    }
  }

  private async purgeIfDue() {
    if (Date.now() - this.lastPurge < 10 * 60_000) return;
    this.lastPurge = Date.now();
    await this.data.query(`DELETE FROM metrics WHERE "timestamp" < now() - make_interval(hours => $1::int)`, [this.retentionHours]);
  }

  /** Enregistre des mesures puis évalue les seuils d’alerte. Retourne le nombre d’alertes créées. */
  async record(samples: Sample[]) {
    if (!samples.length) return { metrics: [] as Metric[], alerts: 0 };
    const result = await this.metrics.createQueryBuilder().insert().into(Metric).values(samples).returning('*').execute();
    const alerts = await this.alerts.evaluate(samples);
    return { metrics: result.raw as Metric[], alerts };
  }

  // --- Lecture -------------------------------------------------------------------------------

  serverExists(id: string) {
    return this.servers.existsBy({ id });
  }

  async series(serverId: string, range: MetricRange = '1h') {
    const server = await this.servers.findOne({ where: { id: serverId }, select: { id: true, name: true, status: true } });
    if (!server) throw new NotFoundException('Serveur introuvable.');
    const seconds = RANGE_SECONDS[range];
    const bucket = Math.max(this.intervalSeconds, Math.ceil(seconds / TARGET_POINTS));

    const [points, [summary], latest] = await Promise.all([
      this.data.query(`
        SELECT to_timestamp((floor(extract(epoch FROM "timestamp") / $2::int) * $2::int)::float8) AS "timestamp",
               (avg("cpuUsage") FILTER (WHERE "isUp"))::float8 AS "cpuUsage",
               (avg("ramUsage") FILTER (WHERE "isUp"))::float8 AS "ramUsage",
               (100.0 * avg(CASE WHEN "isUp" THEN 1 ELSE 0 END))::float8 AS "availability"
        FROM metrics
        WHERE "serverId" = $1 AND "timestamp" >= now() - make_interval(secs => $3::float8)
        GROUP BY 1 ORDER BY 1`, [serverId, bucket, seconds]),
      this.data.query(`
        SELECT count(*)::int AS samples,
               (avg("cpuUsage") FILTER (WHERE "isUp"))::float8 AS "avgCpu", max("cpuUsage")::float8 AS "maxCpu",
               (avg("ramUsage") FILTER (WHERE "isUp"))::float8 AS "avgRam", max("ramUsage")::float8 AS "maxRam",
               (100.0 * avg(CASE WHEN "isUp" THEN 1 ELSE 0 END))::float8 AS availability
        FROM metrics WHERE "serverId" = $1 AND "timestamp" >= now() - make_interval(secs => $2::float8)`, [serverId, seconds]),
      this.metrics.findOne({ where: { serverId }, order: { timestamp: 'DESC' } }),
    ]);

    return {
      server,
      range,
      bucketSeconds: bucket,
      points: points.map((p: Record<string, number | Date | null>) => ({
        timestamp: p.timestamp, cpuUsage: round(p.cpuUsage as number | null), ramUsage: round(p.ramUsage as number | null),
        availability: round(p.availability as number | null, 1),
      })),
      summary: {
        samples: summary.samples as number,
        avgCpu: round(summary.avgCpu), maxCpu: round(summary.maxCpu),
        avgRam: round(summary.avgRam), maxRam: round(summary.maxRam),
        availability: round(summary.availability, 2),
      },
      latest: latest ? { cpuUsage: latest.cpuUsage, ramUsage: latest.ramUsage, isUp: latest.isUp, timestamp: latest.timestamp } : null,
    };
  }

  /** Dernière mesure et disponibilité sur 24 h de chaque serveur. */
  async overview({ projectId, provider }: OverviewFilters = {}) {
    const rows: Record<string, unknown>[] = await this.data.query(`
      SELECT s.id, s.name, s.status, s.provider, s.region, s."projectId",
             m."cpuUsage", m."ramUsage", m."isUp", m."timestamp" AS "measuredAt", a.availability
      FROM servers s
      LEFT JOIN LATERAL (
        SELECT "cpuUsage", "ramUsage", "isUp", "timestamp" FROM metrics
        WHERE "serverId" = s.id ORDER BY "timestamp" DESC LIMIT 1
      ) m ON true
      LEFT JOIN LATERAL (
        SELECT (100.0 * avg(CASE WHEN "isUp" THEN 1 ELSE 0 END))::float8 AS availability FROM metrics
        WHERE "serverId" = s.id AND "timestamp" >= now() - interval '24 hours'
      ) a ON true
      WHERE ($1::uuid IS NULL OR s."projectId" = $1::uuid) AND ($2::text IS NULL OR lower(s.provider) = lower($2::text))
      ORDER BY s.name, s.id`, [projectId ?? null, provider ?? null]);

    return rows.map((row) => ({
      id: row.id as string, name: row.name as string, status: row.status as ServerStatus, provider: row.provider as string,
      region: row.region as string, projectId: row.projectId as string | null,
      latest: row.measuredAt ? {
        cpuUsage: round(row.cpuUsage as number), ramUsage: round(row.ramUsage as number),
        isUp: row.isUp as boolean, timestamp: row.measuredAt as Date,
      } : null,
      availability24h: round(row.availability as number | null),
    }));
  }
}

@Controller()
@UseGuards(SessionGuard)
export class MonitoringController {
  constructor(private readonly monitoring: MonitoringService) {}

  @Get('monitoring/overview')
  overview(@Query() filters: DashboardFilters) { return this.monitoring.overview(filters); }

  @Get('servers/:id/metrics')
  series(@Param('id', ParseUUIDPipe) id: string, @Query() query: MetricQuery) {
    return this.monitoring.series(id, query.range);
  }

  // Saisie manuelle d’une mesure (utile en démonstration pour déclencher une alerte à la demande).
  @Post('servers/:id/metrics')
  @StaffOnly()
  async push(@Param('id', ParseUUIDPipe) id: string, @Body() input: MetricInput) {
    if (!(await this.monitoring.serverExists(id))) throw new NotFoundException('Serveur introuvable.');
    const { metrics, alerts } = await this.monitoring.record([{ serverId: id, ...input }]);
    return { metric: metrics[0], alertsCreated: alerts };
  }
}
