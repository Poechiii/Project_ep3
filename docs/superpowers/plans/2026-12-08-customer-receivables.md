# Customer Receivables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ให้ทีมเลือกลูกค้า สร้างโปรเจกต์ ออกใบแจ้งหนี้ตามงวด บันทึกรับเต็มยอดต่อใบ และตรวจยอดที่รับจริงได้

**Architecture:** เพิ่ม Receivables Controller และ Service ใน Workspace Module เดิม ใช้ Guard เดิมตรวจสิทธิ์ทั้งหน้า EJS และ API ฐานข้อมูลเก็บโปรเจกต์ ใบแจ้งหนี้ และรายการรับเงินแยกกัน โดยให้ Service คำนวณยอดและทำรายการที่อาจชนกันภายใน database transaction

**Tech Stack:** NestJS, TypeScript, TypeORM, PostgreSQL 16, EJS, Vitest, Supertest

**Spec:** [แบบระบบรับเงินจากลูกค้า](../specs/2026-12-08-customer-receivables-design.md)

## Global Constraints

- ใช้ NestJS, TypeORM, PostgreSQL และ EJS ที่มีอยู่
- ทุกบัญชีที่ล็อกอินสามารถเพิ่มลูกค้าและใช้หน้ารับเงินใหม่ได้ การแยกสิทธิ์ของ flow นี้จะทำภายหลัง หน้าสร้างบัญชีพนักงานใช้กฎเดิม
- เก็บยอด THB ความละเอียดสองตำแหน่ง และรับเต็มยอดต่อใบ
- ใช้ยอดที่ตกลงกันให้เป็นฐานเดียวกันทุกเอกสาร รอบนี้ไม่คำนวณภาษี
- เลขโปรเจกต์กับเลขใบแจ้งหนี้ไม่ซ้ำแยกกัน ยอดออกใบแจ้งหนี้สะสมไม่เกินมูลค่าโปรเจกต์
- ใช้ตารางและข้อมูลลูกค้าเดิม ให้แบบฟอร์มเพิ่มลูกค้าเดิมทำงานต่อได้
- เก็บใบแจ้งหนี้กับรายการรับเงินแยกกัน และเก็บหนึ่งรายการรับเงินต่อใบ

## Review Focus

- ผู้ใช้นำรหัสลูกค้าที่ไม่มีอยู่จริงหรือเลขโปรเจกต์ซ้ำมาสร้างโปรเจกต์ จะได้ `404` หรือ `409` ตามลำดับ (Task 1)
- จำนวนเงินสามตำแหน่งหรือจำนวนที่เกินช่วงต้องถูกปฏิเสธ การรวม `0.10` กับ `0.20` ต้องได้ `0.30` พอดี (Tasks 1–2)
- ออกใบแจ้งหนี้พร้อมกันจนอาจเกินมูลค่าโปรเจกต์ ระบบต้องรับเฉพาะยอดที่ยังอยู่ในวงเงิน (Task 2)
- กดรับเงินซ้ำพร้อมกันต้องเกิดรายการรับเงินเดียว และวันที่ผิดปฏิทินต้องถูกปฏิเสธ (Task 3)
- ผู้ยังไม่ล็อกอินเรียก URL หรือ API โดยตรงต้องถูกปฏิเสธ บัญชีพนักงานต้องทำ flow ได้หลังล็อกอิน (Tasks 1–4)

## File map

| ไฟล์ | หน้าที่ |
| --- | --- |
| `src/database/entities/{project,invoice,receipt}.entity.ts` | TypeORM entities สำหรับโปรเจกต์ ใบแจ้งหนี้ และรายการรับเงิน |
| `src/database/migrations/1789545934044-receivables.ts` | เพิ่มตารางทั้งสามตามลำดับการอ้างอิง และย้อนกลับในลำดับตรงข้าม |
| `src/workspace/receivables/{receivables.controller,receivables.service,receivables.dto,money}.ts` | HTTP, กฎธุรกิจและ query, DTO และแปลงยอดระหว่าง decimal กับสตางค์ |
| `src/workspace/workspace.module.ts`, `src/workspace/workspace-access.guard.ts`, `src/workspace/workspace.controller.ts` | ลงทะเบียน feature ใช้การเช็กบัญชีที่ล็อกอิน และเปิดหน้าเพิ่มลูกค้าให้ทุกบัญชีที่ล็อกอิน |
| `views/workspace.ejs`, `views/receivables/{projects,invoices,receipts}.ejs` | เมนูซ้ายและเนื้อหาทั้งสามหน้า |
| `public/js/workspace.js`, `README.md` | ใช้ตัวส่งฟอร์มเดิมเพิ่มการโหลดหน้าใหม่หลังบันทึก และเพิ่มขั้นตอนลองระบบ |
| `test/receivables.e2e-spec.ts` | เปิด app จากโค้ดที่ build แล้วและทดสอบผ่าน HTTP กับ PostgreSQL แยกข้อมูลทดสอบ |

## Shared interfaces and test setup

- JSON ใช้ `id` เป็น integer บวก ยอดเงินเป็น string สองตำแหน่งเมื่อออกจาก API เช่น `"40000.00"` และวันที่เอกสารใช้ `YYYY-MM-DD`
- API ใหม่ทุกเส้นใช้ session ผู้ไม่ล็อกอินได้ `401` บัญชีที่ล็อกอินและเปิดใช้งานใช้ API ใหม่ได้
- การทดสอบรันด้วย `npm.cmd run build` ตามด้วย `npm.cmd run test:e2e -- test/receivables.e2e-spec.ts` ใช้ `-t "ชื่อกลุ่ม"` เพื่อเช็ก red/green ทีละงาน
- E2E สร้างฐานข้อมูลทดสอบชื่อ `receivables_test_<random hex>` ใน PostgreSQL เครื่องพัฒนา รัน migration และ seed บัญชีพนักงานสมมติด้วย child process ที่ตั้ง `DB_NAME` เป็นชื่อนั้น แล้วเปิด `node dist/main.js` บนพอร์ตทดสอบ ใช้ `POST /auth/login` จริงและเก็บ cookie ใน Supertest agent สร้างลูกค้าตั้งต้นและตรวจการเพิ่มลูกค้าผ่าน HTTP ตอน cleanup ให้หยุด child process และ drop เฉพาะฐานข้อมูลสุ่มที่ชุดทดสอบสร้างเอง

### Task 1 — โปรเจกต์ของลูกค้า

**Files:** สร้าง `project.entity.ts`, migration `1789545934044-receivables.ts`, ไฟล์ทั้งสี่ใน `src/workspace/receivables/` และ E2E/helper ตาม File map แก้ Workspace Module กับ Guard

**Interfaces:** `CreateProjectDto` รับ `{ customerId: number; reference: string; name: string; contractAmount: string }` และ `createProject(input: CreateProjectDto): Promise<ProjectSummary>` คืนสี่ฟิลด์เดิมกับ `id` และ `customerName` ผ่าน `POST /api/projects` (`201`) ส่วน `GET /api/projects` คืน `ProjectSummary[]` เรียง ID ใหม่สุดก่อน

- [ ] **เขียน E2E กลุ่ม `receivable projects`** ให้ลูกค้าทดสอบ A สร้างโปรเจกต์ `PO-001` ยอด `"100000.00"` แล้วตรวจ `expect(created.body).toMatchObject({ customerId, reference: 'PO-001', contractAmount: '100000.00' })` และ GET ต้องมีโปรเจกต์คู่กับชื่อลูกค้า ตรวจลูกค้า ID ที่ไม่มี `404`, เลข `PO-001` ซ้ำ `409`, ยอด `"0"`, `"1.001"` หรือ `"1000000000000.00"` ได้ `400` และคำขอจากผู้ที่ยังไม่ล็อกอิน `401`
- [ ] รัน build และ E2E กลุ่มนี้ คาดว่าล้มที่ `POST /api/projects` ยังไม่มี route
- [ ] เพิ่ม `projects` ที่มี FK ไป `customers.id`, `reference VARCHAR(40) UNIQUE`, `name VARCHAR(120)` และ `contract_amount NUMERIC(14,2)` มากกว่า 0 ใช้ trim กับเลขและชื่อก่อนตรวจความยาว ให้ `parseMoney(value: string): bigint` รับทศนิยม 0–2 ตำแหน่ง สูงสุด 12 หลักหน้าจุด และ `formatMoney(cents: bigint): string` คืนสองตำแหน่งเสมอ ใช้ PostgreSQL decimal string กับ bigint สตางค์ในส่วนคำนวณ ตรวจลูกค้าก่อนสร้างและแปลง unique violation เป็น `409`
- [ ] รัน build และ E2E กลุ่มนี้ให้ผ่าน แล้ว commit `feat: add receivable projects`

### Task 2 — ออกใบแจ้งหนี้ตามงวด

**Files:** สร้าง `invoice.entity.ts`, ส่วนตาราง invoices ใน migration ร่วม แก้ DTO, Service, Controller, Workspace Module และ E2E

**Interfaces:** `CreateInvoiceDto` รับ `{ projectId: number; invoiceNumber: string; issueDate: string; amount: string }` และ `createInvoice(input: CreateInvoiceDto): Promise<InvoiceSummary>` คืนสี่ฟิลด์เดิมกับ `id` ผ่าน `POST /api/invoices` ส่วน `GET /api/invoices` คืน `InvoiceSummary[]` เรียง ID ใหม่สุดก่อน

- [ ] **เขียน E2E กลุ่ม `receivable invoices`** ให้โปรเจกต์ 100,000 บาท ออก `"40000.00"` สำเร็จ และออก `"60000.01"` ได้ `409` บนโปรเจกต์อีกตัวให้ส่งใบละ `"60000.00"` พร้อมกันแล้วตรวจ `expect(statuses.sort()).toEqual([201, 409])` ทดสอบมูลค่า `"0.30"` รับการออก `"0.10"` และ `"0.20"` ครบ เลขใบแจ้งหนี้ซ้ำ `409` และคำขอจากผู้ที่ยังไม่ล็อกอิน `401`
- [ ] รัน build และ E2E กลุ่มนี้ คาดว่าล้มเพราะ route ใบแจ้งหนี้ยังไม่มี
- [ ] เพิ่ม `invoices` ที่มี FK `project_id`, `invoice_number VARCHAR(40) UNIQUE`, `issue_date DATE` และ `amount NUMERIC(14,2)` มากกว่า 0 ตรวจวันที่แบบวันปฏิทินจริง ให้ `createInvoice` ล็อกแถวโปรเจกต์ด้วย `pessimistic_write` ก่อนอ่านยอดใบเดิมและ insert ใช้ transaction manager ตัวเดียวตลอด คืน `404` เมื่อไม่มีโปรเจกต์และ `409` เมื่อเกินวงเงินหรือเลขเอกสารซ้ำ
- [ ] รัน build และ E2E รวม Tasks 1–2 ให้ผ่าน แล้ว commit `feat: issue project invoices`

### Task 3 — รับเงินและคำนวณยอด

**Files:** สร้าง `receipt.entity.ts`, ส่วนตาราง receipts ใน migration ร่วม แก้ DTO, Service, Controller, Workspace Module และ E2E

**Interfaces:** `recordReceipt(invoiceId: number, receivedOn: string, receivedById: number): Promise<ReceiptSummary>` คืน `{ id, invoiceId, amount, receivedOn, receivedById }` ผ่าน `POST /api/invoices/:invoiceId/receipt` รับ JSON `{ receivedOn: string }` เท่านั้น ส่วน `GET /api/receivables` คืน `{ projects: ProjectBalance[]; receipts: ReceiptSummary[] }` โดย `ProjectBalance` มี `projectId, reference, name, contractAmount, invoicedAmount, receivedAmount, outstandingAmount, unbilledAmount`

- [ ] **เขียน E2E กลุ่ม `receivable receipts`** ให้โปรเจกต์ 100,000 บาท ออกใบ 40,000 บาท ตรวจ `receivedAmount: '0.00', outstandingAmount: '40000.00', unbilledAmount: '60000.00'` ก่อนรับเงิน ส่งวัน `'2026-02-30'` ต้องได้ `400` ส่งรับเงินวันที่ `'2026-12-08'` พร้อมกันสองครั้งต้องได้ `[201, 409]` หลังรับตรวจ `receivedAmount: '40000.00', outstandingAmount: '0.00', unbilledAmount: '60000.00'` และรายการรับเงินมีแถวเดียว ตรวจ `401` สำหรับผู้ที่ยังไม่ล็อกอิน และ `400` ถ้ามีฟิลด์ `amount` เพิ่มเข้ามาในคำขอ
- [ ] รัน build และ E2E กลุ่มนี้ คาดว่าล้มเพราะ route รับเงินยังไม่มี
- [ ] เพิ่ม `receipts` ที่มี `invoice_id UNIQUE` อ้างใบแจ้งหนี้, `received_by_id` อ้าง `users.id`, `received_on DATE` และ `amount NUMERIC(14,2)` มากกว่า 0 ใช้ยอดเต็มจากใบแจ้งหนี้กับ ID ผู้ใช้จาก Guard คำขอซ้ำคืน `409` จาก unique constraint คำนวณยอดค้างจากยอดออกใบแจ้งหนี้ลบยอดรับ และยอดยังไม่ออกจากมูลค่าโปรเจกต์ลบยอดออกใบแจ้งหนี้ ให้ `GET /api/invoices` เพิ่ม `status: 'pending' | 'received'` โดยดูว่ามี receipt หรือยัง
- [ ] รัน build และ E2E รวม Tasks 1–3 ให้ผ่าน แล้ว commit `feat: record customer receipts and balances`

### Task 4 — ต่อหน้าเว็บและทดสอบทางเดินครบ

**Files:** แก้ Controller, `views/workspace.ejs`, `public/js/workspace.js`, README และ E2E สร้าง partial ใน `views/receivables/` ทั้งสามไฟล์

**Interfaces:** `GET /projects` แสดงรายการโปรเจกต์และฟอร์มเลือกจากลูกค้าเดิม `GET /invoices` แสดงรายการและฟอร์มออกใบตามโปรเจกต์ พร้อมปุ่มรับเงินสำหรับสถานะ `pending` `GET /receipts` แสดงยอดต่อโปรเจกต์และรายการรับเงินจริง ทั้งสามใช้ layout workspace และต้องผ่านการล็อกอิน

- [ ] **เขียน E2E กลุ่ม `receivables pages`** ตรวจว่าบัญชีพนักงานที่ล็อกอินแล้วเห็นลิงก์ `/projects`, `/invoices`, `/receipts` จาก Dashboard และเปิดทั้งสามหน้าได้ `200` ส่วนผู้ที่ยังไม่ล็อกอินเปิด URL ตรงได้ `401` ตรวจฟอร์มหน้าโปรเจกต์มี `action="/api/projects"` และชื่อลูกค้าทดสอบ ตรวจหน้าใบแจ้งหนี้มี `action="/api/invoices/<id>/receipt"` ก่อนรับแล้วหายหลังรับ ตรวจหน้ารับเงินมีเลขอ้างอิงโปรเจกต์และยอด `40000.00`
- [ ] รัน build และ E2E กลุ่มนี้ คาดว่าล้มเพราะเมนูและ route หน้าเว็บยังไม่มี
- [ ] เพิ่ม route render เข้า Workspace, แสดง select ลูกค้า/โปรเจกต์จาก Service และจัดหน้าเป็นตารางกับฟอร์ม ให้ JavaScript แปลงเฉพาะ `customerId` และ `projectId` จาก select เป็น number ส่วนจำนวนเงินส่งเป็น string ให้ฟอร์มใหม่ใช้ `data-reload-on-success` โหลดข้อมูลล่าสุดหลัง API ตอบสำเร็จ และยังแสดง error ในหน้าเดิมเมื่อบันทึกไม่ได้ เพิ่มขั้นตอนลอง flow และตัวอย่างยอดใน README
- [ ] รัน `npm.cmd run build`, `npm.cmd run test:e2e -- test/receivables.e2e-spec.ts` และ `git diff --check` ให้ผ่าน ลองครบ flow ผ่านเบราว์เซอร์ด้วยข้อมูลสมมติ แล้ว commit `feat: add receivables workspace pages`
