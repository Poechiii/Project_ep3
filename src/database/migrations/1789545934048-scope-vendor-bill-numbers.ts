import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ScopeVendorBillNumbers1789545934048 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE vendor_bills DROP CONSTRAINT vendor_bills_bill_number_key,
      ADD CONSTRAINT vendor_bills_contractor_number_key UNIQUE (contractor_id, bill_number)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE vendor_bills DROP CONSTRAINT vendor_bills_contractor_number_key,
      ADD CONSTRAINT vendor_bills_bill_number_key UNIQUE (bill_number)
    `);
  }
}
