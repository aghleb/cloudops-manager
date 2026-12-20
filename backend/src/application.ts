import {
  Body, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, ParseIntPipe, Post, Put, UseGuards,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AuthGuard, Roles, RolesGuard } from "./auth"; // ADAPT, same as servers.ts
import { ApplicationDto } from "./infra.dto";
import { Application, Server } from "./infra";

@Controller()
@UseGuards(AuthGuard)
export class ApplicationsController {
  constructor(
    @InjectRepository(Application) private apps: Repository<Application>,
    @InjectRepository(Server) private servers: Repository<Server>,
  ) {}

  @Get("servers/:serverId/applications")
  list(@Param("serverId", ParseIntPipe) serverId: number) {
    return this.apps.find({ where: { serverId }, relations: { environment: true }, order: { name: "ASC" } });
  }

  @Post("servers/:serverId/applications")
  @UseGuards(RolesGuard)
  @Roles("ADMIN", "DEVOPS")
  async create(@Param("serverId", ParseIntPipe) serverId: number, @Body() dto: ApplicationDto) {
    if (!(await this.servers.existsBy({ id: serverId }))) throw new NotFoundException("Serveur introuvable.");
    return this.apps.save(this.apps.create({ ...dto, serverId }));
  }

  @Put("applications/:id")
  @UseGuards(RolesGuard)
  @Roles("ADMIN", "DEVOPS")
  async update(@Param("id", ParseIntPipe) id: number, @Body() dto: ApplicationDto) {
    const a = await this.apps.findOneBy({ id });
    if (!a) throw new NotFoundException("Application introuvable.");
    Object.assign(a, dto);
    return this.apps.save(a);
  }

  @Delete("applications/:id")
  @HttpCode(204)
  @UseGuards(RolesGuard)
  @Roles("ADMIN", "DEVOPS")
  async remove(@Param("id", ParseIntPipe) id: number) {
    const r = await this.apps.delete(id);
    if (!r.affected) throw new NotFoundException("Application introuvable.");
  }
}