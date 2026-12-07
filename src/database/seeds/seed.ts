import 'dotenv/config';
import bcrypt from 'bcrypt';
import dataSource from '../database.config.js';

async function seedAccount(email: string, password: string, role: 'admin' | 'employee') {
  const hash = await bcrypt.hash(password, 10);
  const inserted = await dataSource.query(
    `INSERT INTO users (email, password, role) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [email, hash, role],
  );
  if (inserted.length) {
    console.log(`Created ${role} account: ${email}`);
    return;
  }

  if (role === 'admin') {
    const [existing] = await dataSource.query(
      'SELECT role, is_active FROM users WHERE email = $1',
      [email],
    );
    if (existing?.role !== 'admin' || !existing?.is_active) {
      throw new Error('ADMIN_SEED_EMAIL already belongs to an account that is not an active admin');
    }
  }
  console.log(`Seed skipped: "${email}" already exists`);
}

async function seed() {
  const { ADMIN_SEED_EMAIL, ADMIN_SEED_PASSWORD, SEED_EMAIL, SEED_PASSWORD } = process.env;
  if (Boolean(ADMIN_SEED_EMAIL) !== Boolean(ADMIN_SEED_PASSWORD) ||
      Boolean(SEED_EMAIL) !== Boolean(SEED_PASSWORD)) {
    throw new Error('Provide both email and password for each seed account');
  }
  if (!ADMIN_SEED_EMAIL && !SEED_EMAIL) {
    throw new Error('Configure an admin or employee seed account in .env');
  }
  if (ADMIN_SEED_EMAIL && ADMIN_SEED_EMAIL === SEED_EMAIL) {
    throw new Error('Use separate email addresses for admin and employee seed accounts');
  }
  if (ADMIN_SEED_PASSWORD &&
      (ADMIN_SEED_PASSWORD.length < 8 || Buffer.byteLength(ADMIN_SEED_PASSWORD, 'utf8') > 72)) {
    throw new Error('ADMIN_SEED_PASSWORD must be at least 8 characters and at most 72 bytes');
  }

  await dataSource.initialize();
  try {
    if (ADMIN_SEED_EMAIL && ADMIN_SEED_PASSWORD) {
      await seedAccount(ADMIN_SEED_EMAIL, ADMIN_SEED_PASSWORD, 'admin');
    }
    if (SEED_EMAIL && SEED_PASSWORD) {
      await seedAccount(SEED_EMAIL, SEED_PASSWORD, 'employee');
    }
  } finally {
    await dataSource.destroy();
  }
}

await seed();
