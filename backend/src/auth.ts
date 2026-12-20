import {
  BadRequestException, Body, CanActivate, Controller, ExecutionContext, Get, HttpCode, Injectable,
  OnApplicationBootstrap, Patch, Post, Req, Res, SetMetadata, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { CookieOptions, Request, Response } from 'express';
import { Repository } from 'typeorm';
import { LoginInput, UpdateProfileInput } from './dto';
import { Role, User } from './model';

const deriveKey = promisify(scrypt);
const cookieName = 'cloudops_session';
export const sessionSeconds = 8 * 60 * 60;
const cookieOptions: CookieOptions = {
  httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/api',
};
const allowedRoles = 'allowed_roles';
export const StaffOnly = () => SetMetadata(allowedRoles, [Role.Admin, Role.DevOps]); // Admin + DevOps
export type Profile = Pick<User, 'id' | 'email' | 'fullName' | 'role'>;
export type SessionRequest = Request & { user: User };
export const AdminOnly = () => SetMetadata(allowedRoles, [Role.Admin]);

export function profile({ id, email, fullName, role }: User): Profile {
  return { id, email, fullName, role };
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64) as Buffer;
  return `${salt}:${key.toString('hex')}`;
}

async function passwordMatches(password: string, passwordHash: string) {
  const [salt, stored] = passwordHash.split(':');
  const key = await deriveKey(password, salt, 64) as Buffer;
  return timingSafeEqual(Buffer.from(stored, 'hex'), key);
}

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async onApplicationBootstrap() {
    const exists = await this.users.existsBy({ bootstrap: true });
    if (exists) return;

    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD ?? '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        password.length < 12 || password.length > 128) {
      throw new Error('Configurer ADMIN_EMAIL et ADMIN_PASSWORD (12 à 128 caractères).');
    }

    await this.users.createQueryBuilder().insert().values({
      email, fullName: 'Administrateur', passwordHash: await hashPassword(password),
      role: Role.Admin, bootstrap: true,
    }).orIgnore().execute();
  }

  async authenticate({ email, password }: LoginInput) {
    const user = await this.users.createQueryBuilder('account')
      .addSelect('account.passwordHash').where('account.email = :email', { email: email.toLowerCase() }).getOne();
    const [salt, stored] = (user?.passwordHash ?? `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
    const key = await deriveKey(password, salt, 64) as Buffer;
    if (!timingSafeEqual(Buffer.from(stored, 'hex'), key) || !user) {
      throw new UnauthorizedException('Adresse e-mail ou mot de passe incorrect.');
    }
    return user;
  }

  async updateProfile(id: string, input: UpdateProfileInput) {
    const user = await this.users.createQueryBuilder('account')
      .addSelect('account.passwordHash').where('account.id = :id', { id }).getOne();
    if (!user) throw new UnauthorizedException('Compte introuvable.');

    if (input.newPassword !== undefined) {
      if (input.currentPassword === undefined) throw new BadRequestException('Le mot de passe actuel est requis.');
      // 400 et non 401 : le frontend traite un 401 comme une session expirée.
      if (!(await passwordMatches(input.currentPassword, user.passwordHash))) {
        throw new BadRequestException('Le mot de passe actuel est incorrect.');
      }
      user.passwordHash = await hashPassword(input.newPassword);
    }
    if (input.fullName !== undefined) user.fullName = input.fullName;
    return profile(await this.users.save(user));
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const token: unknown = request.cookies?.[cookieName];
    if (typeof token !== 'string') throw new UnauthorizedException('Connexion requise.');

    let id: string;
    try {
      const claims = await this.jwt.verifyAsync<{ sub: string }>(token, { algorithms: ['HS256'] });
      id = claims.sub;
    } catch {
      throw new UnauthorizedException('Session expirée. Reconnectez-vous.');
    }

    const user = await this.users.findOneBy({ id });
    if (!user) throw new UnauthorizedException('Compte introuvable.');
    request.user = user;
    const roles = this.reflector.getAllAndOverride<Role[]>(allowedRoles, [context.getHandler(), context.getClass()]);
    return !roles || roles.includes(user.role);
  }
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly jwt: JwtService) {}

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async login(@Body() input: LoginInput, @Res({ passthrough: true }) response: Response) {
    const user = await this.auth.authenticate(input);
    const token = await this.jwt.signAsync({ sub: user.id });
    response.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionSeconds * 1000 });
    return profile(user);
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@Req() request: SessionRequest) {
    return profile(request.user);
  }

  @Patch('me')
  @UseGuards(SessionGuard)
  updateMe(@Req() request: SessionRequest, @Body() input: UpdateProfileInput) {
    return this.auth.updateProfile(request.user.id, input);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie(cookieName, cookieOptions);
  }
}
