import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Logger,
  NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { SessionGuard, SessionRequest, StaffOnly } from './auth';
import { write } from './catalog';
import { Alert, AlertRule, AlertStatus, MetricType, Server } from './infra';
import { AlertFilters, AlertRuleFilters, AlertRuleInput, CreateAlertRuleInput } from './infra.dto';

export interface Sample {
  serverId: string;
  cpuUsage: number;
  ramUsage: number;
  isUp: boolean;
}

const ACTIVE = [AlertStatus.Open, AlertStatus.Acknowledged];
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const labels: Record<MetricType, string> = { [MetricType.Cpu]: 'CPU', [MetricType.Ram]: 'RAM' };

@Injectable()
export class AlertsService {
  private readonly log = new Logger(AlertsService.name);

  constructor(
    private readonly data: DataSource,
    @InjectRepository(Alert) private readonly alerts: Repository<Alert>,
    @InjectRepository(AlertRule) private readonly rules: Repository<AlertRule>,
    @InjectRepository(Server) private readonly servers: Repository<Server>,
  ) {}

  // --- Déclenchement -------------------------------------------------------------------------

  /**
   * Compare les mesures aux seuils actifs et crée une alerte quand un seuil est dépassé.
   * L’index unique partiel « alert_one_active_per_rule » empêche les doublons tant qu’une alerte
   * de la même règle n’est pas résolue, même si deux mesures arrivent en même temps.
   */
  async evaluate(samples: Sample[]): Promise<number> {
    const live = samples.filter(({ isUp }) => isUp);
    if (!live.length) return 0;
    const byServer = new Map(live.map((sample) => [sample.serverId, sample]));
    const rules = await this.rules.find({
      where: { serverId: In([...byServer.keys()]), enabled: true },
      relations: { server: true },
    });

    const created = rules.flatMap((rule) => {
      const sample = byServer.get(rule.serverId)!;
      const value = rule.metricType === MetricType.Cpu ? sample.cpuUsage : sample.ramUsage;
      if (!(value > rule.threshold)) return [];
      return [{
        ruleId: rule.id,
        serverId: rule.serverId,
        severity: rule.severity,
        metricType: rule.metricType,
        threshold: rule.threshold,
        value,
        status: AlertStatus.Open,
        message: `Utilisation ${labels[rule.metricType]} de « ${rule.server?.name ?? 'serveur'} » à ${number.format(value)} % (seuil : ${number.format(rule.threshold)} %)`,
      }];
    });
    if (!created.length) return 0;

    const result = await this.alerts.createQueryBuilder().insert().into(Alert).values(created).orIgnore().returning('id').execute();
    const count = result.raw.length as number;
    if (count) this.log.log(`${count} alerte(s) créée(s)`);
    return count;
  }

  // --- Règles (seuils) -----------------------------------------------------------------------

  private ruleQuery() {
    return this.rules.createQueryBuilder('rule')
      .leftJoin('rule.server', 'server').addSelect(['server.id', 'server.name'])
      .orderBy('server.name', 'ASC').addOrderBy('rule.metricType', 'ASC').addOrderBy('rule.threshold', 'ASC').addOrderBy('rule.id', 'ASC');
  }

  listRules(filters: AlertRuleFilters) {
    const query = this.ruleQuery();
    if (filters.serverId) query.andWhere('rule.serverId = :serverId', { serverId: filters.serverId });
    return query.getMany();
  }

  private async getRule(id: string) {
    const rule = await this.ruleQuery().where('rule.id = :id', { id }).getOne();
    if (!rule) throw new NotFoundException('Règle introuvable.');
    return rule;
  }

  async createRule(input: CreateAlertRuleInput) {
    if (!(await this.servers.existsBy({ id: input.serverId }))) throw new BadRequestException('Serveur introuvable.');
    const rule = await write(
      () => this.rules.save(this.rules.create({ ...input, enabled: input.enabled ?? true })),
      'Une règle identique existe déjà pour ce serveur.',
    );
    return this.getRule(rule.id);
  }

  async updateRule(id: string, input: AlertRuleInput) {
    const rule = await this.rules.findOneBy({ id });
    if (!rule) throw new NotFoundException('Règle introuvable.');
    rule.metricType = input.metricType;
    rule.threshold = input.threshold;
    rule.severity = input.severity;
    if (input.enabled !== undefined) rule.enabled = input.enabled;
    await write(() => this.rules.save(rule), 'Une règle identique existe déjà pour ce serveur.');
    return this.getRule(id);
  }

  async removeRule(id: string) {
    const result = await this.rules.delete(id);
    if (!result.affected) throw new NotFoundException('Règle introuvable.');
  }

  // --- Historique et cycle de vie des alertes --------------------------------------------------

  private alertQuery() {
    return this.alerts.createQueryBuilder('alert')
      .leftJoin('alert.server', 'server').addSelect(['server.id', 'server.name'])
      .orderBy('alert.createdAt', 'DESC').addOrderBy('alert.id', 'ASC');
  }

  async list(filters: AlertFilters) {
    const query = this.alertQuery();
    if (filters.status === 'ACTIVE') query.andWhere('alert.status IN (:...active)', { active: ACTIVE });
    else if (filters.status) query.andWhere('alert.status = :status', { status: filters.status });
    if (filters.severity) query.andWhere('alert.severity = :severity', { severity: filters.severity });
    if (filters.serverId) query.andWhere('alert.serverId = :serverId', { serverId: filters.serverId });
    const limit = filters.limit ?? 50;
    const [items, total] = await query.take(limit).skip(filters.offset ?? 0).getManyAndCount();
    return { items, total, limit, offset: filters.offset ?? 0 };
  }

  async get(id: string) {
    const alert = await this.alertQuery().where('alert.id = :id', { id }).getOne();
    if (!alert) throw new NotFoundException('Alerte introuvable.');
    return alert;
  }

  private async transition(id: string, to: AlertStatus.Acknowledged | AlertStatus.Resolved, actor: string) {
    await this.data.transaction(async (manager) => {
      const alert = await manager.getRepository(Alert).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!alert) throw new NotFoundException('Alerte introuvable.');
      if (alert.status === AlertStatus.Resolved) throw new ConflictException('Cette alerte est déjà résolue.');
      if (to === AlertStatus.Acknowledged && alert.status !== AlertStatus.Open) {
        throw new ConflictException('Cette alerte est déjà acquittée.');
      }
      const now = new Date();
      alert.status = to;
      if (to === AlertStatus.Acknowledged) Object.assign(alert, { acknowledgedAt: now, acknowledgedBy: actor });
      else Object.assign(alert, { resolvedAt: now, resolvedBy: actor });
      await manager.getRepository(Alert).save(alert);
    });
    return this.get(id);
  }

  acknowledge(id: string, actor: string) { return this.transition(id, AlertStatus.Acknowledged, actor); }
  resolve(id: string, actor: string) { return this.transition(id, AlertStatus.Resolved, actor); }
}

@Controller('alert-rules')
@UseGuards(SessionGuard)
export class AlertRulesController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  list(@Query() filters: AlertRuleFilters) { return this.alerts.listRules(filters); }

  @Post()
  @StaffOnly()
  create(@Body() input: CreateAlertRuleInput) { return this.alerts.createRule(input); }

  @Put(':id')
  @StaffOnly()
  update(@Param('id', ParseUUIDPipe) id: string, @Body() input: AlertRuleInput) { return this.alerts.updateRule(id, input); }

  @Delete(':id')
  @StaffOnly()
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) { return this.alerts.removeRule(id); }
}

@Controller('alerts')
@UseGuards(SessionGuard)
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  list(@Query() filters: AlertFilters) { return this.alerts.list(filters); }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) { return this.alerts.get(id); }

  @Patch(':id/acknowledge')
  @StaffOnly()
  acknowledge(@Param('id', ParseUUIDPipe) id: string, @Req() request: SessionRequest) {
    return this.alerts.acknowledge(id, request.user.fullName);
  }

  @Patch(':id/resolve')
  @StaffOnly()
  resolve(@Param('id', ParseUUIDPipe) id: string, @Req() request: SessionRequest) {
    return this.alerts.resolve(id, request.user.fullName);
  }
}
