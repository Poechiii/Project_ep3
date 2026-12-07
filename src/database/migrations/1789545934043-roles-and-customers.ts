import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RolesAndCustomers1789545934043 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'employee',
      ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'manager', 'employee'))
    `);
    await queryRunner.query(`
      CREATE TABLE customers (
        id SERIAL PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        phone VARCHAR(30),
        email VARCHAR(255),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE customers');
    await queryRunner.query('ALTER TABLE users DROP COLUMN role');
  }
}
