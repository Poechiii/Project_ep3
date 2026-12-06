import 'dotenv/config';
import bcrypt from 'bcrypt';
import dataSource from '../database.config.js';

// สร้าง user 1 จาก SEED_EMAIL / SEED_PASSWORD ใน .env — รันซ้ำได้ ถ้ามี email นี้อยู่แล้วจะข้าม
async function seed() {
  const { SEED_EMAIL, SEED_PASSWORD } = process.env;
  if (!SEED_EMAIL || !SEED_PASSWORD) {
    throw new Error('Missing SEED_EMAIL / SEED_PASSWORD in .env');
  }

  await dataSource.initialize();
  try {
    const exists = await dataSource.query('SELECT id FROM users WHERE email = $1', [SEED_EMAIL]);
    if (exists.length > 0) {
      console.log(`Seed skipped: "${SEED_EMAIL}" already exists (id=${exists[0].id})`);
      return;
    }

    const hash = await bcrypt.hash(SEED_PASSWORD, 10);
    const [user] = await dataSource.query(
      'INSERT INTO users (email, password) VALUES ($1, $2) RETURNING id',
      [SEED_EMAIL, hash],
    );
    console.log(`Seeded "${SEED_EMAIL}" (id=${user.id})`);
  } finally {
    await dataSource.destroy();
  }
}

await seed();
