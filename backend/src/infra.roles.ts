import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, UseGuards,
} from "@nestjs/common";

// Runs AFTER SessionGuard (class-level guards run before method-level ones),
// so the user is already on the request.
@Injectable()
export class StaffGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    // ADAPT: where SessionGuard stores the user (req.user is the usual place).
    const role = String(req.user?.role ?? "").toUpperCase();
    if (role !== "ADMIN" && role !== "DEVOPS") {
      throw new ForbiddenException("Action réservée aux rôles Admin et DevOps.");
    }
    return true;
  }
}

export const StaffOnly = () => UseGuards(StaffGuard);