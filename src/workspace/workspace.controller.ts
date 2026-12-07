import { Body, Controller, Get, Header, Post, Render, Req, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateEmployeeDto } from '../auth/dto/create-employee.dto.js';
import { AuthService } from '../auth/service/auth.service.js';
import { Customer } from '../database/entities/customer.entity.js';
import { CreateCustomerDto } from './create-customer.dto.js';
import {
  RequiresPermission,
  WorkspaceAccessGuard,
  type WorkspaceRequest,
} from './workspace-access.guard.js';

@Controller()
@UseGuards(WorkspaceAccessGuard)
export class WorkspaceController {
  constructor(
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly authService: AuthService,
  ) {}

  @Get('dashboard')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  dashboard(@Req() request: WorkspaceRequest) {
    return this.view(request, 'dashboard', 'Dashboard');
  }

  @Get('customers/new')
  @RequiresPermission('createCustomer')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  newCustomer(@Req() request: WorkspaceRequest) {
    return this.view(request, 'customer', 'เพิ่มลูกค้า');
  }

  @Post('customers')
  @RequiresPermission('createCustomer')
  async createCustomer(@Body() body: CreateCustomerDto) {
    await this.customers.insert({
      name: body.name,
      phone: body.phone?.trim() || null,
      email: body.email || null,
    });
    return { success: true };
  }

  @Get('employees/new')
  @RequiresPermission('createEmployee')
  @Header('Cache-Control', 'no-store')
  @Render('workspace')
  newEmployee(@Req() request: WorkspaceRequest) {
    return this.view(request, 'employee', 'เพิ่มพนักงาน');
  }

  @Post('employees')
  @RequiresPermission('createEmployee')
  async createEmployee(@Body() body: CreateEmployeeDto) {
    await this.authService.createEmployee(body);
    return { success: true };
  }

  private view(request: WorkspaceRequest, page: string, title: string) {
    return {
      layout: false,
      page,
      title,
      account: request.account,
      permissions: request.permissions,
    };
  }
}
