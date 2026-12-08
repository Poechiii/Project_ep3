import { Controller, Get, Header, Render, Req, UseGuards } from '@nestjs/common';
import { RequiresPermission, WorkspaceAccessGuard, type WorkspaceRequest } from '../workspace-access.guard.js';
import { TransactionsService } from './transactions.service.js';

@Controller()
@UseGuards(WorkspaceAccessGuard)
@RequiresPermission('manageBusiness')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get('api/transactions')
  @Header('Cache-Control', 'no-store')
  list() {
    return this.transactions.getLedger();
  }

  @Get('transactions')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async page(@Req() request: WorkspaceRequest) {
    return {
      layout: false,
      page: 'transactions',
      title: 'รายการรับ–จ่าย',
      account: request.account,
      permissions: request.permissions,
      ...await this.transactions.getLedger(),
    };
  }
}
