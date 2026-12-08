import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractorPayables1789545934047 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE contractors (
        id SERIAL PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        phone VARCHAR(30),
        email VARCHAR(255)
      );
      CREATE TABLE vendor_bills (
        id SERIAL PRIMARY KEY,
        contractor_id INTEGER NOT NULL REFERENCES contractors(id),
        project_id INTEGER NOT NULL REFERENCES projects(id),
        bill_number VARCHAR(40) NOT NULL UNIQUE,
        description VARCHAR(255) NOT NULL,
        bill_date DATE NOT NULL,
        amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
        status VARCHAR(12) NOT NULL DEFAULT 'draft'
          CHECK (status IN ('draft', 'pending', 'approved', 'rejected')),
        submitted_by_id INTEGER REFERENCES users(id),
        submitted_at TIMESTAMPTZ,
        decided_by_id INTEGER REFERENCES users(id),
        decided_at TIMESTAMPTZ
      );
      CREATE TABLE vendor_bill_installments (
        id SERIAL PRIMARY KEY,
        bill_id INTEGER NOT NULL REFERENCES vendor_bills(id),
        installment_number INTEGER NOT NULL CHECK (installment_number > 0),
        amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
        due_on DATE,
        UNIQUE (bill_id, installment_number)
      );
      CREATE TABLE vendor_payments (
        id SERIAL PRIMARY KEY,
        installment_id INTEGER NOT NULL UNIQUE REFERENCES vendor_bill_installments(id),
        paid_by_id INTEGER NOT NULL REFERENCES users(id),
        paid_on DATE NOT NULL,
        amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE vendor_payments;
      DROP TABLE vendor_bill_installments;
      DROP TABLE vendor_bills;
      DROP TABLE contractors
    `);
  }
}
