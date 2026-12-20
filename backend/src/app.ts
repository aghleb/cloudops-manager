import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController, AuthService, SessionGuard, sessionSeconds } from './auth';
import { ProjectsController, ProjectsService, TeamsController, TeamsService, UsersController } from './catalog';
import { AlertRulesController, AlertsController, AlertsService } from './alerts';
import { ApplicationsController } from './application';
import { DashboardController, DashboardService } from './dashboard';
import { DemoData } from './demo';
import { Alert, AlertRule, Application, Metric, Server } from './infra';
import { AddAlerting1797724800000 } from './migrations/add-alerting';
import { AddInfra1797638400000 } from './migrations/add-infra';
import { Initial1760000000000 } from './migrations/initial';
import { MonitoringController, MonitoringService } from './monitoring';
import { Environment, Project, Team, User } from './model';
import { ServersController } from './servers';

const entities = [User, Team, Project, Environment, Server, Application, Metric, AlertRule, Alert];

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        type: 'postgres',
        host: process.env.DB_HOST ?? 'localhost',
        port: Number(process.env.DB_PORT ?? 5432),
        database: process.env.POSTGRES_DB ?? 'cloudops',
        username: process.env.POSTGRES_USER ?? 'cloudops',
        password: process.env.POSTGRES_PASSWORD,
        entities,
        migrations: [Initial1760000000000, AddInfra1797638400000, AddAlerting1797724800000],
        migrationsRun: true,
        synchronize: false,
        installExtensions: false,
      }),
    }),
    TypeOrmModule.forFeature(entities),
    ScheduleModule.forRoot(),
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_SECRET;
        if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Configurer JWT_SECRET (32 octets minimum).');
        return { secret, signOptions: { algorithm: 'HS256', expiresIn: sessionSeconds } };
      },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 15 }]),
  ],
  controllers: [
    AuthController, UsersController, TeamsController, ProjectsController,
    ServersController, ApplicationsController, MonitoringController,
    AlertRulesController, AlertsController, DashboardController,
  ],
  providers: [
    AuthService, SessionGuard, TeamsService, ProjectsService,
    AlertsService, MonitoringService, DashboardService, DemoData,
  ],
})
export class AppModule {}
