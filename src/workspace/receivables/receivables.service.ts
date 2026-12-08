import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Customer } from '../../database/entities/customer.entity.js';
import { Invoice } from '../../database/entities/invoice.entity.js';
import { Project } from '../../database/entities/project.entity.js';
import { Receipt } from '../../database/entities/receipt.entity.js';
import { formatMoney, parseMoney } from './money.js';
import type { CreateInvoiceDto, CreateProjectDto } from './receivables.dto.js';

type ProjectBalance = {
  projectId: number;
  reference: string;
  name: string;
  contractAmount: string;
  invoicedAmount: string;
  receivedAmount: string;
  outstandingAmount: string;
  unbilledAmount: string;
};
type InvoiceRow = Invoice & { reference: string; status: 'pending' | 'received' };
type ReceiptRow = Receipt & { reference: string; invoiceNumber: string };

@Injectable()
export class ReceivablesService {
  constructor(private readonly dataSource: DataSource) {}

  listCustomers() {
    return this.dataSource.getRepository(Customer).find({
      select: { id: true, name: true },
      order: { name: 'ASC', id: 'ASC' },
    });
  }

  async listProjects() {
    const projects = await this.dataSource.getRepository(Project).find({
      relations: { customer: true },
      order: { id: 'DESC' },
    });
    return projects.map(({ customer, ...project }) => ({ ...project, customerName: customer.name }));
  }

  async createProject(input: CreateProjectDto) {
    const amount = formatMoney(parseMoney(input.contractAmount));
    const customer = await this.dataSource.getRepository(Customer).findOneBy({ id: input.customerId });
    if (!customer) throw new NotFoundException('ไม่พบลูกค้า');

    const project = { ...input, contractAmount: amount };
    const result = await this.dataSource.createQueryBuilder()
      .insert().into(Project).values(project).orIgnore().returning('id').execute();
    const [created] = result.raw as { id: number }[];
    if (!created) throw new ConflictException('เลขโปรเจกต์นี้ถูกใช้แล้ว');
    return { id: created.id, ...project, customerName: customer.name };
  }

  listInvoices() {
    return this.dataSource.query<InvoiceRow[]>(`
      SELECT i.id, i.project_id AS "projectId", i.invoice_number AS "invoiceNumber",
             i.issue_date::text AS "issueDate", i.amount, p.reference,
             CASE WHEN r.id IS NULL THEN 'pending' ELSE 'received' END AS status
      FROM invoices i
      JOIN projects p ON p.id = i.project_id
      LEFT JOIN receipts r ON r.invoice_id = i.id
      ORDER BY i.id DESC
    `);
  }

  async createInvoice(input: CreateInvoiceDto) {
    const amount = parseMoney(input.amount);
    return this.dataSource.transaction(async (manager) => {
      // Lock the project before summing so concurrent invoices cannot exceed its contract amount.
      const project = await manager.findOne(Project, {
        where: { id: input.projectId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!project) throw new NotFoundException('ไม่พบโปรเจกต์');

      const [{ cents }] = await manager.query<{ cents: string }[]>(
        'SELECT COALESCE(SUM(amount) * 100, 0)::bigint::text AS cents FROM invoices WHERE project_id = $1',
        [project.id],
      );
      if (BigInt(cents) + amount > parseMoney(project.contractAmount)) {
        throw new ConflictException('ยอดใบแจ้งหนี้รวมเกินมูลค่าโปรเจกต์');
      }

      const invoice = { ...input, amount: formatMoney(amount) };
      const result = await manager.createQueryBuilder()
        .insert().into(Invoice).values(invoice).orIgnore().returning('id').execute();
      const [created] = result.raw as { id: number }[];
      if (!created) throw new ConflictException('เลขใบแจ้งหนี้นี้ถูกใช้แล้ว');
      return { id: created.id, ...invoice };
    });
  }

  async recordReceipt(invoiceId: number, receivedOn: string, receivedById: number) {
    const invoice = await this.dataSource.getRepository(Invoice).findOneBy({ id: invoiceId });
    if (!invoice) throw new NotFoundException('ไม่พบใบแจ้งหนี้');

    const receipt = { invoiceId, receivedOn, receivedById, amount: invoice.amount };
    const result = await this.dataSource.createQueryBuilder()
      .insert().into(Receipt).values(receipt).orIgnore().returning('id').execute();
    const [created] = result.raw as { id: number }[];
    if (!created) throw new ConflictException('ใบแจ้งหนี้นี้บันทึกรับเงินแล้ว');
    return { id: created.id, ...receipt };
  }

  async getReceivables() {
    // Both queries must see the same snapshot when a receipt is recorded concurrently.
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const projects = await manager.query<ProjectBalance[]>(`
        SELECT p.id AS "projectId", p.reference, p.name, p.contract_amount AS "contractAmount",
               COALESCE(SUM(i.amount), 0.00) AS "invoicedAmount",
               COALESCE(SUM(r.amount), 0.00) AS "receivedAmount",
               COALESCE(SUM(i.amount), 0.00) - COALESCE(SUM(r.amount), 0.00) AS "outstandingAmount",
               p.contract_amount - COALESCE(SUM(i.amount), 0.00) AS "unbilledAmount"
        FROM projects p
        LEFT JOIN invoices i ON i.project_id = p.id
        LEFT JOIN receipts r ON r.invoice_id = i.id
        GROUP BY p.id
        ORDER BY p.id DESC
      `);
      const receipts = await manager.query<ReceiptRow[]>(`
        SELECT r.id, r.invoice_id AS "invoiceId", r.received_by_id AS "receivedById",
               r.received_on::text AS "receivedOn", r.amount,
               p.reference, i.invoice_number AS "invoiceNumber"
        FROM receipts r
        JOIN invoices i ON i.id = r.invoice_id
        JOIN projects p ON p.id = i.project_id
        ORDER BY r.received_on DESC, r.id DESC
      `);
      return { projects, receipts };
    });
  }
}
