import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, ParseUUIDPipe, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SessionGuard, StaffOnly } from './auth';
import { Server } from './infra';
import { ServerFilters, ServerInput } from './infra.dto';
import { Project } from './model';

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

@Controller('servers')
@UseGuards(SessionGuard)
export class ServersController {
  constructor(
    @InjectRepository(Server) private readonly servers: Repository<Server>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  private async assertProject(projectId?: string | null) {
    if (projectId && !(await this.projects.existsBy({ id: projectId }))) {
      throw new BadRequestException('Projet introuvable.');
    }
  }

  private async detail(id: string) {
    const server = await this.servers.createQueryBuilder('server')
      .leftJoin('server.project', 'project').addSelect(['project.id', 'project.name'])
      .leftJoinAndSelect('server.applications', 'application')
      .leftJoinAndSelect('application.environment', 'environment')
      .where('server.id = :id', { id })
      .orderBy('application.name', 'ASC')
      .getOne();
    if (!server) throw new NotFoundException('Serveur introuvable.');
    return server;
  }

  @Get()
  list(@Query() filters: ServerFilters) {
    const query = this.servers.createQueryBuilder('server')
      .leftJoin('server.project', 'project').addSelect(['project.id', 'project.name'])
      .loadRelationCountAndMap('server.applicationCount', 'server.applications')
      .orderBy('server.name', 'ASC').addOrderBy('server.id', 'ASC');
    if (filters.q) {
      query.andWhere(`(server.name ILIKE :q ESCAPE '\\' OR server.ip ILIKE :q ESCAPE '\\')`, { q: `%${escapeLike(filters.q)}%` });
    }
    if (filters.provider) {
      query.andWhere('lower(server.provider) = lower(:provider)', { provider: filters.provider });
    }
    if (filters.status) query.andWhere('server.status = :status', { status: filters.status });
    if (filters.projectId) query.andWhere('server.projectId = :projectId', { projectId: filters.projectId });
    return query.getMany();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.detail(id);
  }

  @Post()
  @StaffOnly()
  async create(@Body() input: ServerInput) {
    await this.assertProject(input.projectId);
    const server = await this.servers.save(this.servers.create({ ...input, projectId: input.projectId ?? null }));
    return this.detail(server.id);
  }

  @Put(':id')
  @StaffOnly()
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() input: ServerInput) {
    const server = await this.servers.findOneBy({ id });
    if (!server) throw new NotFoundException('Serveur introuvable.');
    await this.assertProject(input.projectId);
    Object.assign(server, {
      name: input.name, provider: input.provider, region: input.region, cpu: input.cpu, ram: input.ram,
      storage: input.storage, ip: input.ip, status: input.status,
      ...(input.projectId !== undefined && { projectId: input.projectId }),
    });
    await this.servers.save(server);
    return this.detail(id);
  }

  @Delete(':id')
  @StaffOnly()
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.servers.delete(id);
    if (!result.affected) throw new NotFoundException('Serveur introuvable.');
  }
}
