import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService } from '../auth/service/auth.service.js';
import { UserRole } from '../database/entities/user-role.js';

type Permission = 'manageBusiness' | 'createEmployee';

const permissionsByRole: Record<UserRole, readonly Permission[]> = {
  [UserRole.Admin]: ['manageBusiness', 'createEmployee'],
  [UserRole.Manager]: ['manageBusiness'],
  [UserRole.Employee]: [],
};

const permissionMetadata = Symbol('permission');
export const RequiresPermission = (permission: Permission) =>
  SetMetadata(permissionMetadata, permission);

export interface WorkspaceRequest extends Request {
  account: { id: number; email: string; role: UserRole };
  permissions: readonly Permission[];
}

@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<WorkspaceRequest>();
    const sessionUser = request.session.user;
    if (!sessionUser) {
      throw new UnauthorizedException();
    }

    const account = await this.authService.findActiveAccount(sessionUser.id);
    if (!account) {
      throw new UnauthorizedException();
    }

    const permissions = permissionsByRole[account.role];
    const required = this.reflector.getAllAndOverride<Permission>(
      permissionMetadata,
      [context.getHandler(), context.getClass()],
    );
    if (required && !permissions.includes(required)) {
      throw new ForbiddenException();
    }

    request.account = account;
    request.permissions = permissions;
    return true;
  }
}
