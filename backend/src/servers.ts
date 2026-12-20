import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";

import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";

import { SessionGuard, AdminOnly } from "./auth";
import { ServerDto } from "./infra.dto";
import { Server } from "./infra";

@Controller("servers")
@UseGuards(SessionGuard)
export class ServersController {
  constructor(
    @InjectRepository(Server)
    private readonly servers: Repository<Server>,
  ) {}

  // GET: List all servers
  @Get()
  list(
    @Query("q") q?: string,
    @Query("provider") provider?: string,
    @Query("status") status?: string,
    @Query("projectId") projectId?: string,
  ) {
    const qb = this.servers
      .createQueryBuilder("s")
      .leftJoinAndSelect("s.project", "p")
      .orderBy("s.name", "ASC");

    if (q) {
      qb.andWhere("s.name ILIKE :q", { q: `%${q}%` });
    }

    if (provider) {
      qb.andWhere("s.provider ILIKE :provider", {
        provider: `%${provider}%`,
      });
    }

    if (status) {
      qb.andWhere("s.status = :status", { status });
    }

    if (projectId) {
      qb.andWhere("s.projectId = :projectId", {
        projectId: Number(projectId),
      });
    }

    return qb.getMany();
  }

  // GET: Get one server
  @Get(":id")
  async one(@Param("id", ParseIntPipe) id: number) {
    const server = await this.servers.findOne({
      where: { id },
      relations: { project: true },
    });

    if (!server) {
      throw new NotFoundException("Serveur introuvable.");
    }

    return server;
  }

  // POST: Create a server (ADMIN only)
  @Post()
  @AdminOnly()
  create(@Body() dto: ServerDto) {
    return this.servers.save(this.servers.create(dto));
  }

  // PUT: Update a server (ADMIN only)
  @Put(":id")
  @AdminOnly()
  async update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: ServerDto,
  ) {
    const server = await this.servers.findOneBy({ id });

    if (!server) {
      throw new NotFoundException("Serveur introuvable.");
    }

    Object.assign(server, dto);

    return this.servers.save(server);
  }

  // DELETE: Delete a server (ADMIN only)
  @Delete(":id")
  @HttpCode(204)
  @AdminOnly()
  async remove(@Param("id", ParseIntPipe) id: number) {
    const result = await this.servers.delete(id);

    if (!result.affected) {
      throw new NotFoundException("Serveur introuvable.");
    }
  }
}