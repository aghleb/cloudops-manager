import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode,
  Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, QueryFailedError, Repository } from 'typeorm';
import { AdminOnly, hashPassword, profile, SessionGuard } from './auth';
import { ChangeRoleInput, CreateUserInput, ProjectFilters, ProjectInput, TeamInput } from './dto';
import { Environment, Project, Team, User } from './model';

export async function write<T>(action: () => Promise<T>, conflict: string): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof QueryFailedError) {
      const { code } = error.driverError as { code?: string };
      if (code === '23505') throw new ConflictException(conflict);
      if (code === '23503') throw new ConflictException('Une affectation a changé. Rechargez les données.');
    }
    throw error;
  }
}

@Controller('users')
@UseGuards(SessionGuard)
@AdminOnly()
export class UsersController {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  @Get()
  async list() {
    const users = await this.users.find({
      select: { id: true, email: true, fullName: true, role: true, bootstrap: true },
      order: { fullName: 'ASC', email: 'ASC' },
    });
    return users.map((user) => ({ ...profile(user), protectedRole: user.bootstrap }));
  }

  @Post()
  async create(@Body() input: CreateUserInput) {
    const user = this.users.create({
      email: input.email.toLowerCase(), fullName: input.fullName, role: input.role,
      passwordHash: await hashPassword(input.password),
    });
    return profile(await write(() => this.users.save(user), 'Cette adresse e-mail est déjà utilisée.'));
  }

  @Patch(':id/role')
  async changeRole(@Param('id', ParseUUIDPipe) id: string, @Body() input: ChangeRoleInput) {
    const result = await this.users.update({ id, bootstrap: false }, { role: input.role });
    const user = await this.users.findOneBy({ id });
    if (!user) throw new NotFoundException('Compte introuvable.');
    if (!result.affected) throw new ConflictException('Le rôle du compte administrateur initial est protégé.');
    return profile(user);
  }
}

@Injectable()
export class TeamsService {
  constructor(private readonly data: DataSource) {}

  async list(includeMembers: boolean) {
    const teams = await this.data.getRepository(Team).find({
      relations: { members: includeMembers }, order: { name: 'ASC' },
    });
    return teams.map((team) => ({ id: team.id, name: team.name, members: team.members?.map(profile) }));
  }

  async save(input: TeamInput, id?: string) {
    return write(() => this.data.transaction(async (manager) => {
      const teams = manager.getRepository(Team);
      const team = id ? await teams.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }) : teams.create();
      if (!team) throw new NotFoundException('Équipe introuvable.');
      const members = input.memberIds.length ? await manager.findBy(User, { id: In(input.memberIds) }) : [];
      if (members.length !== input.memberIds.length) throw new BadRequestException('Un membre est introuvable.');
      team.name = input.name;
      team.members = members;
      await teams.save(team);
      return { id: team.id, name: team.name, members: members.map(profile) };
    }), 'Ce nom d’équipe est déjà utilisé.');
  }

  async remove(id: string) {
    const result = await this.data.getRepository(Team).delete(id);
    if (!result.affected) throw new NotFoundException('Équipe introuvable.');
  }
}

@Controller('teams')
@UseGuards(SessionGuard)
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  list() { return this.teams.list(false); }

  @Get('with-members')
  @AdminOnly()
  listWithMembers() { return this.teams.list(true); }

  @Post()
  @AdminOnly()
  create(@Body() input: TeamInput) { return this.teams.save(input); }

  @Put(':id')
  @AdminOnly()
  update(@Param('id', ParseUUIDPipe) id: string, @Body() input: TeamInput) { return this.teams.save(input, id); }

  @Delete(':id')
  @AdminOnly()
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) { return this.teams.remove(id); }
}

@Injectable()
export class ProjectsService {
  constructor(private readonly data: DataSource) {}

  private query(manager = this.data.manager) {
    return manager.getRepository(Project).createQueryBuilder('project')
      .leftJoinAndSelect('project.teams', 'team')
      .leftJoinAndSelect('project.environments', 'environment')
      .orderBy('project.createdAt', 'DESC').addOrderBy('project.id', 'ASC')
      .addOrderBy('team.name', 'ASC').addOrderBy('environment.type', 'ASC');
  }

  list(filters: ProjectFilters) {
    const query = this.query();
    if (filters.search) {
      query.andWhere('(strpos(lower(project.name), lower(:search)) > 0 OR strpos(lower(project.description), lower(:search)) > 0)', { search: filters.search });
    }
    if (filters.teamId) {
      query.andWhere('EXISTS (SELECT 1 FROM project_teams pt WHERE pt.project_id = project.id AND pt.team_id = :teamId)', { teamId: filters.teamId });
    }
    if (filters.environment) {
      query.andWhere('EXISTS (SELECT 1 FROM environments e WHERE e."projectId" = project.id AND e.type = :type)', { type: filters.environment });
    }
    return query.getMany();
  }

  async get(id: string, manager?: EntityManager) {
    const project = await this.query(manager).where('project.id = :id', { id }).getOne();
    if (!project) throw new NotFoundException('Projet introuvable.');
    return project;
  }

  async save(input: ProjectInput, id?: string) {
    return write(() => this.data.transaction(async (manager) => {
      const projects = manager.getRepository(Project);
      const project = id ? await projects.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }) : projects.create();
      if (!project) throw new NotFoundException('Projet introuvable.');
      const teams = input.teamIds.length ? await manager.findBy(Team, { id: In(input.teamIds) }) : [];
      if (teams.length !== input.teamIds.length) throw new BadRequestException('Une équipe est introuvable.');
      project.name = input.name;
      project.description = input.description;
      project.teams = teams;
      await projects.save(project);

      const environments = manager.getRepository(Environment);
      const existing = await environments.findBy({ project: { id: project.id } });
      const removed = existing.filter(({ type }) => !input.environments.includes(type));
      const added = input.environments.filter((type) => !existing.some((environment) => environment.type === type));
      if (removed.length) await environments.delete(removed.map(({ id: environmentId }) => environmentId));
      if (added.length) await environments.insert(added.map((type) => ({ project: { id: project.id }, type })));

      return this.get(project.id, manager);
    }), 'Les affectations du projet ont changé. Rechargez les données.');
  }

  async remove(id: string) {
    const result = await this.data.getRepository(Project).delete(id);
    if (!result.affected) throw new NotFoundException('Projet introuvable.');
  }
}

@Controller('projects')
@UseGuards(SessionGuard)
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Query() filters: ProjectFilters) { return this.projects.list(filters); }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) { return this.projects.get(id); }

  @Post()
  @AdminOnly()
  create(@Body() input: ProjectInput) { return this.projects.save(input); }

  @Put(':id')
  @AdminOnly()
  update(@Param('id', ParseUUIDPipe) id: string, @Body() input: ProjectInput) { return this.projects.save(input, id); }

  @Delete(':id')
  @AdminOnly()
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) { return this.projects.remove(id); }
}
