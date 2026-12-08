import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { Customer } from '../database/entities/customer.entity.js';
import { Invoice } from '../database/entities/invoice.entity.js';
import { Project } from '../database/entities/project.entity.js';
import { Receipt } from '../database/entities/receipt.entity.js';
import { PayablesController } from './payables/payables.controller.js';
import { PayablesService } from './payables/payables.service.js';
import { ReceivablesController } from './receivables/receivables.controller.js';
import { ReceivablesService } from './receivables/receivables.service.js';
import { TransactionsController } from './transactions/transactions.controller.js';
import { TransactionsService } from './transactions/transactions.service.js';
import { WorkspaceAccessGuard } from './workspace-access.guard.js';
import { WorkspaceController } from './workspace.controller.js';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([Customer, Project, Invoice, Receipt])],
  controllers: [WorkspaceController, ReceivablesController, PayablesController, TransactionsController],
  providers: [WorkspaceAccessGuard, ReceivablesService, PayablesService, TransactionsService],
})
export class WorkspaceModule {}
