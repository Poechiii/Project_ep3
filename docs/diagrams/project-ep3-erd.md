# Project_ep3 — ER Diagram

โครงสร้าง PostgreSQL ที่ใช้ในโปรเจกต์ สร้างจาก migration ใน `src/database/migrations/` ดู [ภาพ SVG](project-ep3-erd.svg) สำหรับจัดวางอ่านในหน้าเดียว

```mermaid
erDiagram
    direction LR
    customers ||..o{ projects : "customer_id"
    projects ||..o{ invoices : "project_id"
    projects ||..o{ vendor_bills : "project_id"
    invoices ||..o| receipts : "invoice_id"
    contractors ||..o{ vendor_bills : "contractor_id"
    vendor_bills ||..o{ vendor_bill_installments : "bill_id"
    vendor_bill_installments ||..o| vendor_payments : "installment_id"
    users ||..o{ receipts : "received_by_id"
    users |o..o{ vendor_bills : "submitted_by_id"
    users |o..o{ vendor_bills : "decided_by_id"
    users ||..o{ vendor_payments : "paid_by_id"

    customers {
        integer id PK
        varchar(120) name
        varchar(30) phone "Nullable"
        varchar(255) email "Nullable"
        timestamptz created_at
    }

    projects {
        integer id PK
        integer customer_id FK
        varchar(40) reference UK
        varchar(120) name
        decimal contract_amount
    }

    users {
        integer id PK
        varchar(255) email UK
        varchar(255) password "bcrypt hash"
        varchar(16) role "admin / manager / employee"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    invoices {
        integer id PK
        integer project_id FK
        varchar(40) invoice_number UK
        date issue_date
        decimal amount
    }

    receipts {
        integer id PK
        integer invoice_id FK, UK
        integer received_by_id FK
        date received_on
        decimal amount
    }

    contractors {
        integer id PK
        varchar(120) name
        varchar(30) phone "Nullable"
        varchar(255) email "Nullable"
    }

    vendor_bills {
        integer id PK
        integer contractor_id FK
        integer project_id FK
        varchar(40) bill_number "Unique with contractor_id"
        varchar(255) description
        date bill_date
        decimal amount
        varchar(12) status "draft / pending / approved / rejected"
        integer submitted_by_id FK "Nullable"
        timestamptz submitted_at "Nullable"
        integer decided_by_id FK "Nullable"
        timestamptz decided_at "Nullable"
    }

    vendor_bill_installments {
        integer id PK
        integer bill_id FK
        integer installment_number "Unique with bill_id"
        decimal amount
        date due_on "Nullable"
    }

    vendor_payments {
        integer id PK
        integer installment_id FK, UK
        integer paid_by_id FK
        date paid_on
        decimal amount
    }
```

- **PK** คือคีย์หลักของตาราง **FK** คือคีย์ที่อ้างถึงอีกตาราง และ **UK** คือค่าที่ต้องไม่ซ้ำ
- คู่ `vendor_bills.contractor_id + bill_number` และคู่ `vendor_bill_installments.bill_id + installment_number` ต้องไม่ซ้ำ
- ยอดเงินใช้ `NUMERIC(14,2)` บทบาทผู้ใช้เก็บใน `users.role` ซึ่งรับค่า `admin`, `manager` หรือ `employee`
- ใบแจ้งหนี้หนึ่งใบมีรายการรับเงินได้สูงสุดหนึ่งรายการ งวดจ่ายหนึ่งงวดมีรายการจ่ายจริงได้สูงสุดหนึ่งรายการ
- หน้า **รายการรับ–จ่าย** อ่านข้อมูลจากตารางเหล่านี้และคำนวณยอดจากเอกสารต้นทาง โครงสร้างนี้จึงใช้ข้อมูลจาก `invoices`, `receipts`, `vendor_bills`, `vendor_bill_installments` และ `vendor_payments`
