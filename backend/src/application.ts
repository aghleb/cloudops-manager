import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, ParseUUIDPipe, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SessionGuard, StaffOnly } from './auth';
import { write } from './catalog';
import { Application, Server } from './infra';
import { ApplicationFilters, ApplicationInput } from './infra.dto';
import { Environment } from './model';
import { escapeLike } from './servers';

const DUPLICATE = 'Cette application est déjà déclarée sur ce serveur.';

@Controller()
@UseGuards(SessionGuard)
export class ApplicationsController {
  constructor(
    @InjectRepository(Application) private readonly apps: Repository<Application>,
    @InjectRepository(Server) private readonly servers: Repository<Server>,
    @InjectRepository(Environment) private readonly environments: Repository<Environment>,
  ) {}

  private query() {
    return this.apps.createQueryBuilder('application')
      .leftJoin('application.server', 'server').addSelect(['server.id', 'server.name'])
      .leftJoinAndSelect('application.environment', 'environment')
      .orderBy('application.name', 'ASC').addOrderBy('application.id', 'ASC');
  }

  private async get(id: string) {
    const application = await this.query().where('application.id = :id', { id }).getOne();
    if (!application) throw new NotFoundException('Application introuvable.');
    return application;
  }

  // Un environnement n’est valable que s’il appartient au projet auquel le serveur est rattaché.
  private async assertEnvironment(server: Server, environmentId?: string | null) {
    if (!environmentId) return;
    const environment = await this.environments.findOne({ where: { id: environmentId }, relations: { project: true } });
    if (!environment) throw new BadRequestException('Environnement introuvable.');
    if (!server.projectId) throw new BadRequestException('Rattachez d’abord le serveur à un projet pour choisir un environnement.');
    if (environment.project.id !== server.projectId) {
      throw new BadRequestException('Cet environnement n’appartient pas au projet du serveur.');
    }
  }

  @Get('applications')
  list(@Query() filters: ApplicationFilters) {
    const query = this.query();
    if (filters.q) query.andWhere(`application.name ILIKE :q ESCAPE '\\'`, { q: `%${escapeLike(filters.q)}%` });
    if (filters.serverId) query.andWhere('application.serverId = :serverId', { serverId: filters.serverId });
    if (filters.status) query.andWhere('application.status = :status', { status: filters.status });
    if (filters.environment) query.andWhere('environment.type = :type', { type: filters.environment });
    return query.getMany();
  }

  @Get('applications/:id')
  one(@Param('id', ParseUUIDPipe) id: string) {
    return this.get(id);
  }

  @Get('servers/:serverId/applications')
  async listForServer(@Param('serverId', ParseUUIDPipe) serverId: string) {
    if (!(await this.servers.existsBy({ id: serverId }))) throw new NotFoundException('Serveur introuvable.');
    return this.query().where('application.serverId = :serverId', { serverId }).getMany();
  }

  @Post('servers/:serverId/applications')
  @StaffOnly()
  async create(@Param('serverId', ParseUUIDPipe) serverId: string, @Body() input: ApplicationInput) {
    const server = await this.servers.findOneBy({ id: serverId });
    if (!server) throw new NotFoundException('Serveur introuvable.');
    await this.assertEnvironment(server, input.environmentId);
    const application = await write(
      () => this.apps.save(this.apps.create({ ...input, serverId, environmentId: input.environmentId ?? null })),
      DUPLICATE,
    );
    return this.get(application.id);
  }

  @Put('applications/:id')
  @StaffOnly()
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() input: ApplicationInput) {
    const application = await this.apps.findOneBy({ id });
    if (!application) throw new NotFoundException('Application introuvable.');
    if (input.environmentId !== undefined) {
      const server = await this.servers.findOneByOrFail({ id: application.serverId });
      await this.assertEnvironment(server, input.environmentId);
      application.environmentId = input.environmentId;
    }
    application.name = input.name;
    application.version = input.version;
    application.status = input.status;
    await write(() => this.apps.save(application), DUPLICATE);
    return this.get(id);
  }

  @Delete('applications/:id')
  @StaffOnly()
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.apps.delete(id);
    if (!result.affected) throw new NotFoundException('Application introuvable.');
  }
}
