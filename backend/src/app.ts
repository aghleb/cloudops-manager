import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController, AuthService, SessionGuard, sessionSeconds } from './auth';
import { ProjectsController, ProjectsService, TeamsController, TeamsService, UsersController } from './catalog';
import { Initial1760000000000 } from './migrations/initial';
import { Environment, Project, Team, User } from './model';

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
        entities: [User, Team, Project, Environment],
        migrations: [Initial1760000000000],
        migrationsRun: true,
        synchronize: false,
        installExtensions: false,
      }),
    }),
    TypeOrmModule.forFeature([User]),
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_SECRET;
        if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Configurer JWT_SECRET (32 octets minimum).');
        return { secret, signOptions: { algorithm: 'HS256', expiresIn: sessionSeconds } };
      },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 15 }]),
  ],
  controllers: [AuthController, UsersController, TeamsController, ProjectsController],
  providers: [AuthService, SessionGuard, TeamsService, ProjectsService],
})
export class AppModule {}
