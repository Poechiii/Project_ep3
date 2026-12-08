import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { CreateCustomerDto } from '../create-customer.dto.js';
import { formatMoney, parseMoney } from '../receivables/money.js';
import type { CreateInstallmentDto, CreateVendorBillDto, DecideVendorBillDto } from './payables.dto.js';

type BillStatus = 'draft' | 'pending' | 'approved' | 'rejected';
type Bill = {
  id: number;
  contractorName: string;
  projectReference: string;
  billNumber: string;
  description: string;
  billDate: string;
  amount: string;
  status: BillStatus;
};
type Installment = {
  id: number;
  number: number;
  amount: string;
  dueOn: string | null;
  paidOn: string | null;
};

const billQuery = `
  SELECT b.id, c.name AS "contractorName", p.reference AS "projectReference",
         b.bill_number AS "billNumber", b.description, b.bill_date::text AS "billDate", b.amount, b.status
  FROM vendor_bills b
  JOIN contractors c ON c.id = b.contractor_id
  JOIN projects p ON p.id = b.project_id
`;

@Injectable()
export class PayablesService {
  constructor(private readonly dataSource: DataSource) {}

  listContractors() {
    return this.dataSource.query<{ id: number; name: string; phone: string | null; email: string | null }[]>(
      'SELECT id, name, phone, email FROM contractors ORDER BY name, id',
    );
  }

  async createContractor(input: CreateCustomerDto) {
    const [contractor] = await this.dataSource.query<{ id: number; name: string }[]>(`
      INSERT INTO contractors (name, phone, email) VALUES ($1, $2, $3) RETURNING id, name
    `, [input.name, input.phone?.trim() || null, input.email || null]);
    return contractor;
  }

  listBills(status: BillStatus | null = null) {
    return this.dataSource.query<Bill[]>(
      `${billQuery} WHERE ($1::varchar IS NULL OR b.status = $1) ORDER BY b.id DESC`, [status],
    );
  }

  async createBill(input: CreateVendorBillDto) {
    const amount = formatMoney(parseMoney(input.amount));
    const [bill] = await this.dataSource.query<{ id: number; status: BillStatus }[]>(`
      INSERT INTO vendor_bills (contractor_id, project_id, bill_number, description, bill_date, amount)
      SELECT c.id, p.id, $3, $4, $5, $6
      FROM contractors c CROSS JOIN projects p WHERE c.id = $1 AND p.id = $2
      ON CONFLICT (contractor_id, bill_number) DO NOTHING RETURNING id, status
    `, [input.contractorId, input.projectId, input.billNumber, input.description, input.billDate, amount]);
    if (bill) return bill;
    const [exists] = await this.dataSource.query<{ complete: boolean }[]>(`
      SELECT EXISTS (SELECT 1 FROM contractors WHERE id = $1)
         AND EXISTS (SELECT 1 FROM projects WHERE id = $2) AS complete
    `, [input.contractorId, input.projectId]);
    if (!exists.complete) throw new NotFoundException('ไม่พบผู้รับเหมาหรือโปรเจกต์');
    throw new ConflictException('ผู้รับเหมารายนี้ใช้เลขใบวางบิลนี้แล้ว');
  }

  submit(billId: number, accountId: number) {
    return this.dataSource.transaction(async (manager) => {
      await this.lockBill(manager, billId, 'draft');
      await manager.query(`
        UPDATE vendor_bills SET status = 'pending', submitted_by_id = $2, submitted_at = now() WHERE id = $1
      `, [billId, accountId]);
      return { status: 'pending' };
    });
  }

  decide(billId: number, decision: DecideVendorBillDto['decision'], accountId: number) {
    return this.dataSource.transaction(async (manager) => {
      await this.lockBill(manager, billId, 'pending');
      await manager.query(`
        UPDATE vendor_bills SET status = $2, decided_by_id = $3, decided_at = now() WHERE id = $1
      `, [billId, decision, accountId]);
      return { status: decision };
    });
  }

  addInstallment(billId: number, input: CreateInstallmentDto) {
    const amount = parseMoney(input.amount);
    return this.dataSource.transaction(async (manager) => {
      const bill = await this.lockBill(manager, billId, 'approved');
      const [total] = await manager.query<{ cents: string; nextNumber: number }[]>(`
        SELECT COALESCE(SUM(amount) * 100, 0)::bigint::text AS cents,
               COALESCE(MAX(installment_number), 0) + 1 AS "nextNumber"
        FROM vendor_bill_installments WHERE bill_id = $1
      `, [billId]);
      if (BigInt(total.cents) + amount > parseMoney(bill.amount)) {
        throw new ConflictException('ยอดแบ่งงวดเกินยอดใบวางบิล');
      }
      const [installment] = await manager.query<{ id: number }[]>(`
        INSERT INTO vendor_bill_installments (bill_id, installment_number, amount, due_on)
        VALUES ($1, $2, $3, $4) RETURNING id
      `, [billId, total.nextNumber, formatMoney(amount), input.dueOn ?? null]);
      return installment;
    });
  }

  schedule(billId: number, installmentId: number, dueOn: string | null) {
    return this.dataSource.transaction(async (manager) => {
      await this.lockBill(manager, billId, 'approved');
      await this.getUnpaidInstallment(manager, billId, installmentId);
      await manager.query('UPDATE vendor_bill_installments SET due_on = $2 WHERE id = $1', [installmentId, dueOn]);
      return { dueOn };
    });
  }

  pay(billId: number, installmentId: number, paidOn: string, accountId: number) {
    return this.dataSource.transaction(async (manager) => {
      const bill = await this.lockBill(manager, billId, 'approved');
      const installment = await this.getUnpaidInstallment(manager, billId, installmentId);
      const [{ complete }] = await manager.query<{ complete: boolean }[]>(`
        SELECT COALESCE(SUM(amount), 0) = $2::numeric AS complete
        FROM vendor_bill_installments WHERE bill_id = $1
      `, [billId, bill.amount]);
      if (!complete) throw new ConflictException('แบ่งงวดให้ครบยอดใบวางบิลก่อนจ่ายเงิน');

      const [payment] = await manager.query<{ id: number }[]>(`
        INSERT INTO vendor_payments (installment_id, paid_by_id, paid_on, amount)
        VALUES ($1, $2, $3, $4) RETURNING id
      `, [installmentId, accountId, paidOn, installment.amount]);
      return payment;
    });
  }

  getBill(billId: number) {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const [bill] = await manager.query<Bill[]>(`${billQuery} WHERE b.id = $1`, [billId]);
      if (!bill) throw new NotFoundException('ไม่พบใบวางบิล');
      const installments = await manager.query<Installment[]>(`
        SELECT i.id, i.installment_number AS number, i.amount, i.due_on::text AS "dueOn",
               p.paid_on::text AS "paidOn"
        FROM vendor_bill_installments i
        LEFT JOIN vendor_payments p ON p.installment_id = i.id
        WHERE i.bill_id = $1 ORDER BY i.installment_number
      `, [billId]);
      let allocated = 0n;
      let paid = 0n;
      for (const installment of installments) {
        const amount = parseMoney(installment.amount);
        allocated += amount;
        if (installment.paidOn) paid += amount;
      }
      const amount = parseMoney(bill.amount);
      return {
        ...bill,
        installments,
        allocatedAmount: formatMoney(allocated),
        unallocatedAmount: formatMoney(amount - allocated),
        paidAmount: formatMoney(paid),
        outstandingAmount: formatMoney(amount - paid),
      };
    });
  }

  private async lockBill(manager: EntityManager, billId: number, requiredStatus: BillStatus) {
    // All workflow mutations take the same bill lock before reading or changing its installments.
    const [bill] = await manager.query<{ status: BillStatus; amount: string }[]>(
      'SELECT status, amount FROM vendor_bills WHERE id = $1 FOR UPDATE', [billId],
    );
    if (!bill) throw new NotFoundException('ไม่พบใบวางบิล');
    if (bill.status !== requiredStatus) throw new ConflictException('สถานะใบวางบิลไม่อนุญาตให้ทำรายการนี้');
    return bill;
  }

  private async getUnpaidInstallment(manager: EntityManager, billId: number, installmentId: number) {
    const [installment] = await manager.query<{ amount: string; paid: boolean }[]>(`
      SELECT i.amount, (p.id IS NOT NULL) AS paid FROM vendor_bill_installments i
      LEFT JOIN vendor_payments p ON p.installment_id = i.id
      WHERE i.bill_id = $1 AND i.id = $2
    `, [billId, installmentId]);
    if (!installment) throw new NotFoundException('ไม่พบงวดจ่าย');
    if (installment.paid) throw new ConflictException('งวดนี้จ่ายเงินไปแล้ว');
    return installment;
  }
}
