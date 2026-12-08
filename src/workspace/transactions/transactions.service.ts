import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { formatMoney, parseMoney } from '../receivables/money.js';

type LedgerStatus = 'received' | 'pending_receipt' | 'paid' | 'pending_payment' | 'unallocated';

type LedgerRow = {
  kind: 'income' | 'expense';
  status: LedgerStatus;
  sourceId: number;
  sourceNumber: string;
  installmentNumber: number | null;
  projectReference: string;
  counterparty: string;
  date: string | null;
  amount: string;
};

@Injectable()
export class TransactionsService {
  constructor(private readonly dataSource: DataSource) {}

  async getLedger() {
    // Each amount occupies one row: an invoice, an installment, or the remainder of an approved bill.
    const rows = await this.dataSource.query<LedgerRow[]>(`
      WITH approved_bills AS (
        SELECT b.id, b.bill_number, b.bill_date, b.amount, c.name AS counterparty, p.reference
        FROM vendor_bills b
        JOIN contractors c ON c.id = b.contractor_id
        JOIN projects p ON p.id = b.project_id
        WHERE b.status = 'approved'
      ), allocations AS (
        SELECT i.bill_id, SUM(i.amount) AS allocated
        FROM vendor_bill_installments i JOIN approved_bills b ON b.id = i.bill_id
        GROUP BY i.bill_id
      ), ledger AS (
        SELECT 'income' AS kind,
               CASE WHEN r.id IS NULL THEN 'pending_receipt' ELSE 'received' END AS status,
               i.id AS "sourceId", i.invoice_number AS "sourceNumber", NULL::integer AS "installmentNumber",
               p.reference AS "projectReference", c.name AS counterparty,
               COALESCE(r.received_on, i.issue_date) AS date, COALESCE(r.amount, i.amount) AS amount
        FROM invoices i
        JOIN projects p ON p.id = i.project_id
        JOIN customers c ON c.id = p.customer_id
        LEFT JOIN receipts r ON r.invoice_id = i.id

        UNION ALL

        SELECT 'expense', CASE WHEN vp.id IS NULL THEN 'pending_payment' ELSE 'paid' END,
               b.id, b.bill_number, i.installment_number, b.reference, b.counterparty,
               COALESCE(vp.paid_on, i.due_on), COALESCE(vp.amount, i.amount)
        FROM approved_bills b
        JOIN vendor_bill_installments i ON i.bill_id = b.id
        LEFT JOIN vendor_payments vp ON vp.installment_id = i.id

        UNION ALL

        SELECT 'expense', 'unallocated', b.id, b.bill_number, NULL, b.reference,
               b.counterparty, b.bill_date, b.amount - COALESCE(a.allocated, 0)
        FROM approved_bills b
        LEFT JOIN allocations a ON a.bill_id = b.id
        WHERE b.amount > COALESCE(a.allocated, 0)
      )
      SELECT kind, status, "sourceId", "sourceNumber", "installmentNumber", "projectReference",
             counterparty, date::text AS date, amount
      FROM ledger
      ORDER BY ledger.date DESC NULLS LAST, kind, "sourceId" DESC, "installmentNumber" DESC NULLS LAST
    `);

    const total: Record<LedgerStatus, bigint> = {
      received: 0n, pending_receipt: 0n, paid: 0n, pending_payment: 0n, unallocated: 0n,
    };
    for (const row of rows) total[row.status] += parseMoney(row.amount);

    return {
      rows,
      summary: {
        received: formatMoney(total.received),
        pendingReceipts: formatMoney(total.pending_receipt),
        paid: formatMoney(total.paid),
        pendingPayments: formatMoney(total.pending_payment),
        unallocated: formatMoney(total.unallocated),
        outstandingPayments: formatMoney(total.pending_payment + total.unallocated),
        netCash: formatMoney(total.received - total.paid),
      },
    };
  }
}
