import { randomBytes } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import request from 'supertest';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

process.loadEnvFile();

const databaseName = `receivables_test_${randomBytes(6).toString('hex')}`;
const testEmail = 'employee@example.test';
const adminEmail = 'admin@example.test';
const managerEmail = 'manager@example.test';
const testPassword = 'ReceivablesTest!42';
const database = new Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

let server: ChildProcess | undefined;
let databaseCreated = false;
let baseUrl: string;
let employee: ReturnType<typeof request.agent>;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;
let customerId: number;

async function runNode(args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error(output);
}

beforeAll(async () => {
  await database.connect();
  await database.query(`CREATE DATABASE "${databaseName}"`);
  databaseCreated = true;
  const holder = createServer();
  holder.listen(0, '127.0.0.1');
  await once(holder, 'listening');
  const address = holder.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  await new Promise<void>((resolve, reject) => holder.close((error) => error ? reject(error) : resolve()));
  const env = {
    ...process.env,
    PORT: String(address.port),
    NODE_ENV: 'test',
    DB_NAME: databaseName,
    ADMIN_SEED_EMAIL: adminEmail,
    ADMIN_SEED_PASSWORD: testPassword,
    SEED_EMAIL: testEmail,
    SEED_PASSWORD: testPassword,
  };
  await runNode(['--import', 'tsx', 'node_modules/typeorm/cli.js', '-d', 'src/database/database.config.ts', 'migration:run'], env);
  await runNode(['--import', 'tsx', 'src/database/seeds/seed.ts'], env);
  const fixtures = new Client({
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    user: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: databaseName,
  });
  await fixtures.connect();
  try {
    const result = await fixtures.query('INSERT INTO customers (name) VALUES ($1) RETURNING id', ['Example Customer']);
    customerId = result.rows[0].id;
  } finally {
    await fixtures.end();
  }
  server = spawn(process.execPath, ['dist/main.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  server.stdout?.on('data', (chunk) => { output += chunk; });
  server.stderr?.on('data', (chunk) => { output += chunk; });
  baseUrl = `http://127.0.0.1:${address.port}`;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (server.exitCode !== null) throw new Error(output);
    const ready = await fetch(`${baseUrl}/auth/login`, { signal: AbortSignal.timeout(500) })
      .then((response) => response.ok, () => false);
    if (ready) {
      employee = request.agent(baseUrl);
      await employee.post('/auth/login').send({ email: testEmail, password: testPassword }).expect(200);
      admin = request.agent(baseUrl);
      await admin.post('/auth/login').send({ email: adminEmail, password: testPassword }).expect(200);
      await admin.post('/employees').send({ email: managerEmail, password: testPassword, role: 'manager' }).expect(201);
      manager = request.agent(baseUrl);
      await manager.post('/auth/login').send({ email: managerEmail, password: testPassword }).expect(200);
      return;
    }
    await delay(100);
  }
  throw new Error(`Test server did not start: ${output}`);
}, 30_000);

afterAll(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  try {
    if (databaseCreated) await database.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
  } finally {
    await database.end();
  }
});

describe('workspace roles', () => {
  const businessPages = [
    '/customers/new', '/projects', '/invoices', '/receipts',
    '/contractors', '/vendor-bills', '/bill-approvals', '/transactions',
  ];

  it('shows business pages to admin and manager and keeps employee on the dashboard', async () => {
    for (const operator of [admin, manager]) {
      const dashboard = await operator.get('/dashboard').expect(200);
      for (const path of businessPages) {
        expect(dashboard.text).toContain(`href="${path}"`);
        await operator.get(path).expect(200);
      }
    }
    expect((await admin.get('/dashboard').expect(200)).text).toContain('href="/employees/new"');
    expect((await manager.get('/dashboard').expect(200)).text).not.toContain('href="/employees/new"');
    await admin.get('/employees/new').expect(200);
    await manager.get('/employees/new').expect(403);
    await manager.post('/employees').send({}).expect(403);

    const dashboard = await employee.get('/dashboard').expect(200);
    for (const path of [...businessPages, '/employees/new']) {
      expect(dashboard.text).not.toContain(`href="${path}"`);
      await employee.get(path).expect(403);
    }
    await employee.post('/auth/logout').expect(303);
    await employee.get('/dashboard').expect(401);
    await employee.post('/auth/login').send({ email: testEmail, password: testPassword }).expect(200);
  });

  it('rejects direct employee access to financial data and mutations', async () => {
    for (const path of ['/api/projects', '/api/invoices', '/api/receivables', '/api/vendor-bills',
      '/api/vendor-bills/1', '/vendor-bills/1', '/api/transactions']) {
      await employee.get(path).expect(403);
    }
    for (const path of ['/customers', '/api/projects', '/api/invoices', '/api/invoices/1/receipt',
      '/api/contractors', '/api/vendor-bills', '/api/vendor-bills/1/submit', '/api/vendor-bills/1/decision',
      '/api/vendor-bills/1/installments', '/api/vendor-bills/1/installments/1/payment', '/employees']) {
      await employee.post(path).send({}).expect(403);
    }
    await employee.patch('/api/vendor-bills/1/installments/1').send({}).expect(403);
  });
});

async function createProject(reference: string, contractAmount = '100000.00') {
  const response = await manager.post('/api/projects')
    .send({ customerId, reference, name: 'Customer project', contractAmount }).expect(201);
  return response.body.id as number;
}

async function createInvoice(projectId: number, invoiceNumber: string, amount: string) {
  const response = await manager.post('/api/invoices')
    .send({ projectId, invoiceNumber, issueDate: '2026-12-08', amount }).expect(201);
  return response.body.id as number;
}

describe('customer receivables', () => {
  it('allows a signed-in manager to add a customer and create a project', async () => {
    await manager.post('/customers').send({ name: 'Customer entered through the form' }).expect(201);
    const projectId = await createProject('PO-001');
    const list = await manager.get('/api/projects').expect(200);
    expect(list.body).toContainEqual({
      id: projectId, customerId, reference: 'PO-001', name: 'Customer project',
      customerName: 'Example Customer', contractAmount: '100000.00',
    });
    await manager.post('/api/projects').send({
      customerId: 2147483647, reference: 'NO-CUSTOMER', name: 'Missing customer', contractAmount: '10',
    }).expect(404);
    await manager.post('/api/projects').send({
      customerId, reference: 'PO-001', name: 'Duplicate', contractAmount: '10',
    }).expect(409);
    await manager.post('/api/projects').send({
      customerId, reference: 'BAD-MONEY', name: 'Bad precision', contractAmount: '1.001',
    }).expect(400);
  });

  it('enforces the project ceiling even when invoices are submitted concurrently', async () => {
    const projectId = await createProject('PO-002');
    const attempts = await Promise.all(['INV-002A', 'INV-002B'].map((invoiceNumber) =>
      manager.post('/api/invoices').send({
        projectId, invoiceNumber, issueDate: '2026-12-08', amount: '60000.00',
      }),
    ));
    expect(attempts.map((response) => response.status).sort()).toEqual([201, 409]);
    const decimalProject = await createProject('PO-DECIMAL', '0.30');
    await createInvoice(decimalProject, 'INV-DEC-A', '0.10');
    await createInvoice(decimalProject, 'INV-DEC-B', '0.20');
  });

  it('records one full payment and reports billed, outstanding and unbilled separately', async () => {
    const projectId = await createProject('PO-003');
    const invoiceId = await createInvoice(projectId, 'INV-003', '40000');
    const getBalance = async () => {
      const reports = await manager.get('/api/receivables').expect(200);
      return reports.body.projects.find((project: { projectId: number }) => project.projectId === projectId);
    };
    expect(await getBalance()).toMatchObject({
      invoicedAmount: '40000.00', receivedAmount: '0.00',
      outstandingAmount: '40000.00', unbilledAmount: '60000.00',
    });
    const receiptPath = `/api/invoices/${invoiceId}/receipt`;
    await manager.post(receiptPath).send({ receivedOn: '2026-02-30' }).expect(400);
    await manager.post(receiptPath).send({ receivedOn: '2026-12-08', amount: '1.00' }).expect(400);
    const attempts = await Promise.all([1, 2].map(() =>
      manager.post(receiptPath).send({ receivedOn: '2026-12-08' }),
    ));
    expect(attempts.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await getBalance()).toMatchObject({
      receivedAmount: '40000.00', outstandingAmount: '0.00', unbilledAmount: '60000.00',
    });
    const receipts = await manager.get('/api/receivables').expect(200);
    expect(receipts.body.receipts.filter((row: { invoiceId: number }) => row.invoiceId === invoiceId)).toHaveLength(1);
  });

  it('allows an manager to use the receivables pages after signing in', async () => {
    await request(baseUrl).get('/dashboard').expect(401);
    await request(baseUrl).get('/api/receivables').expect(401);
    const dashboard = await manager.get('/dashboard').expect(200);
    for (const path of ['/customers/new', '/projects', '/invoices', '/receipts']) {
      expect(dashboard.text).toContain(`href="${path}"`);
      await manager.get(path).expect(200);
    }
    await manager.get('/employees/new').expect(403);
    await manager.post('/employees').send({}).expect(403);
    const projectId = await createProject('PO-UI');
    const invoiceId = await createInvoice(projectId, 'INV-UI', '40000.00');
    const receiptPath = `/api/invoices/${invoiceId}/receipt`;
    expect((await manager.get('/invoices')).text).toContain(receiptPath);
    await manager.post(receiptPath).send({ receivedOn: '2026-12-08' }).expect(201);
    expect((await manager.get('/invoices')).text).not.toContain(receiptPath);
    expect((await manager.get('/receipts')).text).toContain('PO-UI');
  });
});

describe('contractor payables', () => {
  it('submits bills, requires approval and full allocation, then records each payment once', async () => {
    await request(baseUrl).get('/api/vendor-bills').expect(401);
    const contractor = await manager.post('/api/contractors')
      .send({ name: 'Example Contractor', phone: '0800000000' }).expect(201);
    const projectId = await createProject('PO-PAYABLES');
    const bill = await manager.post('/api/vendor-bills').send({
      contractorId: contractor.body.id, projectId, billNumber: 'BILL-001',
      description: 'Installation', billDate: '2026-12-08', amount: '60000.00',
    }).expect(201);
    const billPath = `/api/vendor-bills/${bill.body.id}`;
    await manager.post(`${billPath}/installments`).send({ amount: '30000' }).expect(409);
    await manager.post(`${billPath}/decision`).send({ decision: 'approved' }).expect(409);
    await manager.post(`${billPath}/submit`).expect(201);
    expect((await manager.get('/bill-approvals').expect(200)).text).toContain('BILL-001');
    await manager.post(`${billPath}/decision`).send({ decision: 'approved' }).expect(201);
    await manager.post(`${billPath}/decision`).send({ decision: 'rejected' }).expect(409);

    const first = await manager.post(`${billPath}/installments`).send({ amount: '30000' }).expect(201);
    const firstPath = `${billPath}/installments/${first.body.id}`;
    await manager.post(`${firstPath}/payment`).send({ paidOn: '2026-12-09' }).expect(409);
    await manager.patch(firstPath).send({ dueOn: '2026-12-15' }).expect(200);
    await manager.patch(firstPath).send({ dueOn: '2026-02-30' }).expect(400);
    await manager.post(`${billPath}/installments`).send({ amount: '30000.01' }).expect(409);
    const allocations = await Promise.all([1, 2].map(() =>
      manager.post(`${billPath}/installments`).send({ amount: '30000' }),
    ));
    expect(allocations.map((response) => response.status).sort()).toEqual([201, 409]);
    const payments = await Promise.all([1, 2].map(() =>
      manager.post(`${firstPath}/payment`).send({ paidOn: '2026-12-09' }),
    ));
    expect(payments.map((response) => response.status).sort()).toEqual([201, 409]);
    await manager.patch(firstPath).send({ dueOn: '2026-12-16' }).expect(409);
    const detail = await manager.get(billPath).expect(200);
    expect(detail.body).toMatchObject({
      status: 'approved', allocatedAmount: '60000.00', unallocatedAmount: '0.00',
      paidAmount: '30000.00', outstandingAmount: '30000.00',
    });
    expect((await manager.get(`/vendor-bills/${bill.body.id}`).expect(200)).text).toContain('30000.00');
    await manager.get('/contractors').expect(200);
    await manager.get('/vendor-bills').expect(200);
  });

  it('keeps a rejected bill out of the installment flow', async () => {
    const contractor = await manager.post('/api/contractors').send({ name: 'Other Contractor' }).expect(201);
    const projectId = await createProject('PO-REJECTED');
    const { body } = await manager.post('/api/vendor-bills').send({
      contractorId: contractor.body.id, projectId, billNumber: 'BILL-REJECTED',
      description: 'Review required', billDate: '2026-12-08', amount: '10',
    }).expect(201);
    const secondContractor = await manager.post('/api/contractors').send({ name: 'Third Contractor' }).expect(201);
    const sharedNumber = { projectId, billNumber: 'BILL-REJECTED', description: 'Separate supplier', billDate: '2026-12-08', amount: '10' };
    await manager.post('/api/vendor-bills').send({ ...sharedNumber, contractorId: secondContractor.body.id }).expect(201);
    await manager.post('/api/vendor-bills').send({ ...sharedNumber, contractorId: secondContractor.body.id }).expect(409);
    const path = `/api/vendor-bills/${body.id}`;
    await manager.post(`${path}/submit`).expect(201);
    await manager.post(`${path}/decision`).send({ decision: 'rejected' }).expect(201);
    await manager.post(`${path}/installments`).send({ amount: '10' }).expect(409);
    expect((await manager.get(path).expect(200)).body.status).toBe('rejected');
  });
});

describe('combined cash ledger', () => {
  it('counts actual cash separately and includes each unpaid or unallocated amount once', async () => {
    await request(baseUrl).get('/api/transactions').expect(401);
    await request(baseUrl).get('/transactions').expect(401);
    const before = (await manager.get('/api/transactions').expect(200)).body.summary;
    const add = (field: string, deltaInCents: bigint) => {
      const cents = BigInt(before[field].replace('.', '')) + deltaInCents;
      const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
      return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
    };
    const projectId = await createProject('PO-LEDGER');
    const receivedInvoice = await createInvoice(projectId, 'INV-LEDGER-RECEIVED', '10000.25');
    await createInvoice(projectId, 'INV-LEDGER-PENDING', '20000');
    await manager.post(`/api/invoices/${receivedInvoice}/receipt`)
      .send({ receivedOn: '2026-12-09' }).expect(201);
    const contractor = await manager.post('/api/contractors').send({ name: 'Ledger Contractor' }).expect(201);
    const createBill = async (billNumber: string, amount: string) =>
      (await manager.post('/api/vendor-bills').send({
        contractorId: contractor.body.id, projectId, billNumber, description: 'Ledger work',
        billDate: '2026-12-08', amount,
      }).expect(201)).body.id;
    const billId = await createBill('BILL-LEDGER', '60000');
    const draftId = await createBill('BILL-LEDGER-DRAFT', '700');
    const pendingId = await createBill('BILL-LEDGER-PENDING', '800');
    const rejectedId = await createBill('BILL-LEDGER-REJECTED', '900');
    for (const id of [billId, pendingId, rejectedId]) {
      await manager.post(`/api/vendor-bills/${id}/submit`).expect(201);
    }
    await manager.post(`/api/vendor-bills/${rejectedId}/decision`).send({ decision: 'rejected' }).expect(201);
    await manager.post(`/api/vendor-bills/${billId}/decision`).send({ decision: 'approved' }).expect(201);
    const bill = `/api/vendor-bills/${billId}`;
    const first = await manager.post(`${bill}/installments`).send({ amount: '30000', dueOn: '2026-12-15' }).expect(201);

    const split = (await manager.get('/api/transactions').expect(200)).body;
    expect(split.summary).toMatchObject({
      received: add('received', 1_000_025n), pendingReceipts: add('pendingReceipts', 2_000_000n),
      paid: before.paid, pendingPayments: add('pendingPayments', 3_000_000n),
      unallocated: add('unallocated', 3_000_000n), outstandingPayments: add('outstandingPayments', 6_000_000n),
      netCash: add('netCash', 1_000_025n),
    });
    const projectRows = split.rows.filter((row: { projectReference: string }) => row.projectReference === 'PO-LEDGER');
    expect(projectRows).toHaveLength(4);
    expect(projectRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'received', amount: '10000.25', date: '2026-12-09' }),
      expect.objectContaining({ status: 'pending_receipt', amount: '20000.00', date: '2026-12-08' }),
      expect.objectContaining({ status: 'pending_payment', amount: '30000.00', date: '2026-12-15' }),
      expect.objectContaining({ status: 'unallocated', amount: '30000.00' }),
    ]));
    expect(projectRows.some((row: { sourceId: number; kind: string }) =>
      row.kind === 'expense' && [draftId, pendingId, rejectedId].includes(row.sourceId))).toBe(false);

    await manager.post(`${bill}/installments`).send({ amount: '30000' }).expect(201);
    await manager.post(`${bill}/installments/${first.body.id}/payment`)
      .send({ paidOn: '2026-12-10' }).expect(201);
    const settled = (await manager.get('/api/transactions').expect(200)).body;
    expect(settled.summary).toMatchObject({
      paid: add('paid', 3_000_000n), pendingPayments: add('pendingPayments', 3_000_000n),
      unallocated: before.unallocated, outstandingPayments: add('outstandingPayments', 3_000_000n),
      netCash: add('netCash', -1_999_975n),
    });
    expect(settled.rows).toContainEqual(expect.objectContaining({
      sourceId: billId, status: 'paid', amount: '30000.00', date: '2026-12-10',
    }));
    expect(settled.rows.some((row: { sourceId: number; status: string }) =>
      row.sourceId === billId && row.status === 'unallocated')).toBe(false);
    expect((await manager.get('/dashboard').expect(200)).text).toContain('href="/transactions"');
    const page = await manager.get('/transactions').expect(200);
    expect(page.text).toContain('INV-LEDGER-RECEIVED');
    expect(page.text).toContain(`href="/vendor-bills/${billId}"`);
    expect(page.text).toContain(settled.summary.netCash);
  });
});
