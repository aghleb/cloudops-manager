import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { hashPassword } from './auth';
import {
  Alert, AlertRule, AlertStatus, Application, ApplicationStatus, Metric, MetricType, Server, ServerStatus, Severity,
} from './infra';
import { initialLoad, nextLoad, sampleFrom } from './monitoring';
import { Environment, EnvironmentType, Project, Role, Team, User } from './model';

const HISTORY_MINUTES = 120;

/**
 * Jeu de données de démonstration, créé une seule fois quand SEED_DEMO=true et que la base ne
 * contient encore aucun serveur. Les graphiques sont ainsi remplis dès la première ouverture.
 */
@Injectable()
export class DemoData implements OnApplicationBootstrap {
  private readonly log = new Logger(DemoData.name);

  constructor(private readonly data: DataSource) {}

  async onApplicationBootstrap() {
    if (process.env.SEED_DEMO !== 'true') return;
    const password = process.env.DEMO_PASSWORD ?? '';
    if (password.length < 12 || password.length > 128) {
      throw new Error('Configurer DEMO_PASSWORD (12 à 128 caractères) pour utiliser SEED_DEMO=true.');
    }

    try {
      if (await this.seed(password)) {
        this.log.log('Données de démonstration créées (comptes devops@cloudops.local et viewer@cloudops.local).');
      }
    } catch (error) {
      // Les données de démonstration ne doivent jamais empêcher l’API de démarrer.
      this.log.error(`Données de démonstration non créées : ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private seed(password: string) {
    return this.data.transaction(async (manager) => {
      // Verrou applicatif : un seul démarrage à la fois peut initialiser les données.
      await manager.query('SELECT pg_advisory_xact_lock(727274)');
      // Déjà initialisé (compte de démonstration présent) ou base utilisée : ne rien toucher.
      if (await manager.getRepository(User).existsBy({ email: 'devops@cloudops.local' })) return false;
      if (await manager.getRepository(Server).count()) return false;

      const passwordHash = await hashPassword(password);
      await manager.getRepository(User).createQueryBuilder().insert().values([
        { email: 'devops@cloudops.local', fullName: 'Sami DevOps', role: Role.DevOps, passwordHash },
        { email: 'viewer@cloudops.local', fullName: 'Lina Viewer', role: Role.Viewer, passwordHash },
      ]).orIgnore().execute();

      const team = await manager.getRepository(Team).save({
        name: 'Équipe Web',
        members: await manager.getRepository(User).find({ where: [{ email: 'devops@cloudops.local' }, { email: 'viewer@cloudops.local' }] }),
      });
      const projectRepo = manager.getRepository(Project);
      const shop = await projectRepo.save({ name: 'Site e-commerce', description: 'Boutique en ligne et son API.', teams: [team] });
      const mobile = await projectRepo.save({ name: 'Application mobile', description: 'API et services de l’application mobile.', teams: [team] });
      const envRepo = manager.getRepository(Environment);
      const env = async (project: Project, type: EnvironmentType) => (await envRepo.save({ project, type })).id;
      const shopDev = await env(shop, EnvironmentType.Dev);
      const shopStaging = await env(shop, EnvironmentType.Staging);
      const shopProd = await env(shop, EnvironmentType.Prod);
      const mobileProd = await env(mobile, EnvironmentType.Prod);

      const serverRepo = manager.getRepository(Server);
      const make = (name: string, provider: string, region: string, cpu: number, ram: number, storage: number, ip: string,
        status: ServerStatus, projectId: string) => serverRepo.save({ name, provider, region, cpu, ram, storage, ip, status, projectId });
      const web = await make('web-prod-01', 'OVH', 'Gravelines', 4, 16, 200, '203.0.113.10', ServerStatus.Running, shop.id);
      const db = await make('db-prod-01', 'AWS', 'eu-west-3', 8, 32, 500, '203.0.113.20', ServerStatus.Running, shop.id);
      const staging = await make('web-staging-01', 'Hetzner', 'Nuremberg', 2, 4, 80, '198.51.100.30', ServerStatus.Running, shop.id);
      const api = await make('api-mobile-01', 'Scaleway', 'Paris', 2, 8, 100, '198.51.100.40', ServerStatus.Running, mobile.id);
      const batch = await make('batch-legacy-01', 'OVH', 'Roubaix', 2, 4, 50, '192.0.2.50', ServerStatus.Maintenance, shop.id);
      const backup = await make('backup-01', 'AWS', 'eu-west-1', 2, 4, 1000, '192.0.2.60', ServerStatus.Stopped, mobile.id);

      const appRepo = manager.getRepository(Application);
      const app = (serverId: string, name: string, version: string, status: ApplicationStatus, environmentId: string | null) =>
        ({ serverId, name, version, status, environmentId });
      await appRepo.save([
        app(web.id, 'nginx', '1.27.2', ApplicationStatus.Running, shopProd),
        app(web.id, 'storefront-next', '3.8.0', ApplicationStatus.Running, shopProd),
        app(db.id, 'postgresql', '16.4', ApplicationStatus.Running, shopProd),
        app(staging.id, 'storefront-next', '3.9.0-rc1', ApplicationStatus.Running, shopStaging),
        app(staging.id, 'redis', '7.2.5', ApplicationStatus.Error, shopStaging),
        app(staging.id, 'mailhog', '1.0.1', ApplicationStatus.Stopped, shopDev),
        app(api.id, 'nest-api', '2.4.1', ApplicationStatus.Running, mobileProd),
        app(batch.id, 'cron-exports', '0.9.3', ApplicationStatus.Stopped, null),
      ]);

      const ruleRepo = manager.getRepository(AlertRule);
      const rule = (serverId: string, metricType: MetricType, threshold: number, severity: Severity) =>
        ruleRepo.save({ serverId, metricType, threshold, severity });
      const webCpu = await rule(web.id, MetricType.Cpu, 90, Severity.Critical);
      const dbRam = await rule(db.id, MetricType.Ram, 80, Severity.High);
      await rule(api.id, MetricType.Cpu, 75, Severity.Medium);
      await rule(staging.id, MetricType.Cpu, 85, Severity.Low);

      // Historique de mesures : une mesure par minute sur les deux dernières heures.
      const rows: Partial<Metric>[] = [];
      const start = Date.now() - HISTORY_MINUTES * 60_000;
      for (const server of [web, db, staging, api, backup]) {
        let load = initialLoad();
        for (let minute = 0; minute <= HISTORY_MINUTES; minute++) {
          const timestamp = new Date(start + minute * 60_000);
          if (server.status === ServerStatus.Stopped) {
            rows.push({ serverId: server.id, cpuUsage: 0, ramUsage: 0, isUp: false, timestamp });
            continue;
          }
          load = nextLoad(load);
          rows.push({ serverId: server.id, ...sampleFrom(load), timestamp });
        }
      }
      await manager.getRepository(Metric).createQueryBuilder().insert().values(rows).execute();

      // Historique d’incidents : un résolu, un acquitté, un ouvert.
      const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
      await manager.getRepository(Alert).save([
        {
          ruleId: webCpu.id, serverId: web.id, metricType: MetricType.Cpu, threshold: 90, value: 94.2, severity: Severity.Critical,
          status: AlertStatus.Resolved, message: 'Utilisation CPU de « web-prod-01 » à 94,2 % (seuil : 90 %)',
          createdAt: ago(95), acknowledgedAt: ago(90), acknowledgedBy: 'Sami DevOps', resolvedAt: ago(80), resolvedBy: 'Sami DevOps',
        },
        {
          ruleId: null, serverId: staging.id, metricType: MetricType.Ram, threshold: 85, value: 88.6, severity: Severity.Medium,
          status: AlertStatus.Resolved, message: 'Utilisation RAM de « web-staging-01 » à 88,6 % (seuil : 85 %)',
          createdAt: ago(60), resolvedAt: ago(50), resolvedBy: 'Administrateur',
        },
        {
          ruleId: dbRam.id, serverId: db.id, metricType: MetricType.Ram, threshold: 80, value: 83.1, severity: Severity.High,
          status: AlertStatus.Acknowledged, message: 'Utilisation RAM de « db-prod-01 » à 83,1 % (seuil : 80 %)',
          createdAt: ago(20), acknowledgedAt: ago(15), acknowledgedBy: 'Sami DevOps',
        },
      ]);
      return true;
    });
  }
}
