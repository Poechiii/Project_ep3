import {
  BadRequestException, Body, Controller, Get, Header, Param, Patch, Post, Render, Req,
  UseGuards, type PipeTransform,
} from '@nestjs/common';
import { CreateCustomerDto } from '../create-customer.dto.js';
import { ReceivablesService } from '../receivables/receivables.service.js';
import { RequiresPermission, WorkspaceAccessGuard, type WorkspaceRequest } from '../workspace-access.guard.js';
import {
  CreateInstallmentDto, CreateVendorBillDto, DecideVendorBillDto, PayInstallmentDto, ScheduleInstallmentDto,
} from './payables.dto.js';
import { PayablesService } from './payables.service.js';

class PayablesIdPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    if (!/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2_147_483_647) {
      throw new BadRequestException('หมายเลขรายการไม่ถูกต้อง');
    }
    return Number(value);
  }
}

@Controller()
@UseGuards(WorkspaceAccessGuard)
@RequiresPermission('manageBusiness')
export class PayablesController {
  constructor(private readonly payables: PayablesService, private readonly receivables: ReceivablesService) {}

  @Post('api/contractors')
  createContractor(@Body() input: CreateCustomerDto) {
    return this.payables.createContractor(input);
  }

  @Get('api/vendor-bills')
  listBills() {
    return this.payables.listBills();
  }

  @Post('api/vendor-bills')
  createBill(@Body() input: CreateVendorBillDto) {
    return this.payables.createBill(input);
  }

  @Get('api/vendor-bills/:billId')
  getBill(@Param('billId', PayablesIdPipe) billId: number) {
    return this.payables.getBill(billId);
  }

  @Post('api/vendor-bills/:billId/submit')
  submit(@Param('billId', PayablesIdPipe) billId: number, @Req() request: WorkspaceRequest) {
    return this.payables.submit(billId, request.account.id);
  }

  @Post('api/vendor-bills/:billId/decision')
  decide(
    @Param('billId', PayablesIdPipe) billId: number,
    @Body() input: DecideVendorBillDto,
    @Req() request: WorkspaceRequest,
  ) {
    return this.payables.decide(billId, input.decision, request.account.id);
  }

  @Post('api/vendor-bills/:billId/installments')
  addInstallment(@Param('billId', PayablesIdPipe) billId: number, @Body() input: CreateInstallmentDto) {
    return this.payables.addInstallment(billId, input);
  }

  @Patch('api/vendor-bills/:billId/installments/:installmentId')
  schedule(
    @Param('billId', PayablesIdPipe) billId: number,
    @Param('installmentId', PayablesIdPipe) installmentId: number,
    @Body() input: ScheduleInstallmentDto,
  ) {
    return this.payables.schedule(billId, installmentId, input.dueOn ?? null);
  }

  @Post('api/vendor-bills/:billId/installments/:installmentId/payment')
  pay(
    @Param('billId', PayablesIdPipe) billId: number,
    @Param('installmentId', PayablesIdPipe) installmentId: number,
    @Body() input: PayInstallmentDto,
    @Req() request: WorkspaceRequest,
  ) {
    return this.payables.pay(billId, installmentId, input.paidOn, request.account.id);
  }

  @Get('contractors')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async contractors(@Req() request: WorkspaceRequest) {
    return {
      ...this.view(request, 'contractors', 'ผู้รับเหมา'),
      contractors: await this.payables.listContractors(),
    };
  }

  @Get('vendor-bills')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async bills(@Req() request: WorkspaceRequest) {
    const [bills, contractors, projects] = await Promise.all([
      this.payables.listBills(), this.payables.listContractors(), this.receivables.listProjects(),
    ]);
    return { ...this.view(request, 'vendorBills', 'ใบวางบิล'), bills, contractors, projects };
  }

  @Get('bill-approvals')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async approvals(@Req() request: WorkspaceRequest) {
    return {
      ...this.view(request, 'billApprovals', 'อนุมัติใบวางบิล'),
      bills: await this.payables.listBills('pending'),
    };
  }

  @Get('vendor-bills/:billId')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  async bill(@Param('billId', PayablesIdPipe) billId: number, @Req() request: WorkspaceRequest) {
    return { ...this.view(request, 'vendorBill', 'รายละเอียดใบวางบิล'), bill: await this.payables.getBill(billId) };
  }

  private view(request: WorkspaceRequest, page: string, title: string) {
    return {
      layout: false, page, title, account: request.account, permissions: request.permissions,
      billStatuses: { draft: 'ฉบับร่าง', pending: 'รออนุมัติ', approved: 'อนุมัติแล้ว', rejected: 'ไม่อนุมัติ' },
    };
  }
}
