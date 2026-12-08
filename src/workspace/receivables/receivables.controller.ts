import {
  BadRequestException, Body, Controller, Get, Header, Param, ParseIntPipe, Post, Render, Req, UseGuards,
} from '@nestjs/common';
import { RequiresPermission, WorkspaceAccessGuard, type WorkspaceRequest } from '../workspace-access.guard.js';
import { CreateInvoiceDto, CreateProjectDto, RecordReceiptDto } from './receivables.dto.js';
import { ReceivablesService } from './receivables.service.js';

@Controller()
@UseGuards(WorkspaceAccessGuard)
@RequiresPermission('manageBusiness')
export class ReceivablesController {
  constructor(private readonly receivables: ReceivablesService) {}

  @Get('api/projects')
  listProjects() {
    return this.receivables.listProjects();
  }

  @Post('api/projects')
  createProject(@Body() input: CreateProjectDto) {
    return this.receivables.createProject(input);
  }

  @Get('api/invoices')
  listInvoices() {
    return this.receivables.listInvoices();
  }

  @Post('api/invoices')
  createInvoice(@Body() input: CreateInvoiceDto) {
    return this.receivables.createInvoice(input);
  }

  @Post('api/invoices/:invoiceId/receipt')
  recordReceipt(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @Body() input: RecordReceiptDto,
    @Req() request: WorkspaceRequest,
  ) {
    if (invoiceId < 1 || invoiceId > 2_147_483_647) {
      throw new BadRequestException('หมายเลขใบแจ้งหนี้ไม่ถูกต้อง');
    }
    return this.receivables.recordReceipt(invoiceId, input.receivedOn, request.account.id);
  }

  @Get('api/receivables')
  getReceivables() {
    return this.receivables.getReceivables();
  }

  @Get('projects')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async projects(@Req() request: WorkspaceRequest) {
    const [projects, customers] = await Promise.all([
      this.receivables.listProjects(),
      this.receivables.listCustomers(),
    ]);
    return { ...this.view(request, 'projects', 'โปรเจกต์'), projects, customers };
  }

  @Get('invoices')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async invoices(@Req() request: WorkspaceRequest) {
    const [projects, invoices] = await Promise.all([
      this.receivables.listProjects(),
      this.receivables.listInvoices(),
    ]);
    return { ...this.view(request, 'invoices', 'ใบแจ้งหนี้'), projects, invoices };
  }

  @Get('receipts')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async receipts(@Req() request: WorkspaceRequest) {
    return { ...this.view(request, 'receipts', 'รับเงิน'), ...await this.receivables.getReceivables() };
  }

  private view(request: WorkspaceRequest, page: string, title: string) {
    return { layout: false, page, title, account: request.account, permissions: request.permissions };
  }
}
