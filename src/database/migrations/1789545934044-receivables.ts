import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Receivables1789545934044 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE projects (
        id SERIAL PRIMARY KEY,
        customer_id INTEGER NOT NULL REFERENCES customers(id),
        reference VARCHAR(40) NOT NULL UNIQUE,
        name VARCHAR(120) NOT NULL,
        contract_amount NUMERIC(14,2) NOT NULL CHECK (contract_amount > 0)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE invoices (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id),
        invoice_number VARCHAR(40) NOT NULL UNIQUE,
        issue_date DATE NOT NULL,
        amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)
      )
    `);
    await queryRunner.query('CREATE INDEX invoices_project_id_idx ON invoices(project_id)');
    await queryRunner.query(`
      CREATE TABLE receipts (
        id SERIAL PRIMARY KEY,
        invoice_id INTEGER NOT NULL UNIQUE REFERENCES invoices(id),
        received_by_id INTEGER NOT NULL REFERENCES users(id),
        received_on DATE NOT NULL,
        amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE receipts');
    await queryRunner.query('DROP TABLE invoices');
    await queryRunner.query('DROP TABLE projects');
  }
}
