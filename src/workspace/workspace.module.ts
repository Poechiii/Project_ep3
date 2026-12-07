import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { Customer } from '../database/entities/customer.entity.js';
import { WorkspaceAccessGuard } from './workspace-access.guard.js';
import { WorkspaceController } from './workspace.controller.js';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([Customer])],
  controllers: [WorkspaceController],
  providers: [WorkspaceAccessGuard],
})
export class WorkspaceModule {}
