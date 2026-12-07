# Project_ep3

ระบบจัดการลูกค้าและพนักงานสำหรับทีมขนาดเล็ก ใช้บัญชีที่ Admin สร้างให้เพื่อเข้าสู่ระบบและเข้าถึงเมนูตามบทบาท

**NestJS · TypeScript · EJS · PostgreSQL 16**

## สิทธิ์การเข้าถึง

| หน้า | Admin | ผู้จัดการ | พนักงาน |
| --- | :---: | :---: | :---: |
| Dashboard | ✓ | ✓ | ✓ |
| เพิ่มลูกค้า | ✓ | ✓ | — |
| เพิ่มพนักงาน | ✓ | — | — |

Dashboard เป็นหน้าตั้งต้นหลังล็อกอิน หน้าเพิ่มลูกค้าบังคับกรอกชื่อ ส่วนเบอร์โทรและอีเมลเป็นตัวเลือก Admin สร้างบัญชีผู้จัดการและพนักงานได้จากหน้าเพิ่มพนักงาน โดยระบบปิดการสมัครบัญชีด้วยตัวเอง

## เริ่มใช้งานบน Windows

เตรียม **Node.js และ npm** (ทดสอบกับ Node.js 26) กับ **Docker Desktop** ที่เปิดอยู่ ตัวเว็บรันบนเครื่อง ส่วน PostgreSQL รันใน Docker

### 1. Clone และลงแพ็กเกจ

```powershell
git clone https://github.com/Poechiii/Project_ep3.git
cd Project_ep3
npm.cmd ci
Copy-Item .env.example .env
```

### 2. ตั้งค่าใน `.env`

เปิด `.env` แล้วใส่ค่าตามตัวอย่าง แทนค่าที่ขึ้นต้นด้วย `your-` ด้วยค่าของคุณเองก่อนรัน

```dotenv
NODE_ENV=development
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USERNAME=app_user
DB_PASSWORD=your-local-db-password
DB_NAME=project_ep3
SESSION_SECRET=your-random-session-secret
ADMIN_SEED_EMAIL=admin@example.test
ADMIN_SEED_PASSWORD=your-initial-admin-password
```

รหัสผ่าน Admin ต้องมีอย่างน้อย 8 ตัวอักษรและไม่เกิน 72 ไบต์ ค่า `SEED_EMAIL` และ `SEED_PASSWORD` ในไฟล์ตัวอย่างใช้สำหรับบัญชีพนักงานทดลอง จะเว้นทั้งคู่ไว้ก็ได้ Git ข้ามไฟล์ `.env` ของแต่ละคนตามกฎใน `.gitignore`

### 3. เปิดฐานข้อมูลและรันเว็บ

```powershell
docker compose up -d postgres
docker compose exec -T postgres pg_isready -h 127.0.0.1
```

เมื่อเห็น `accepting connections` ให้รันคำสั่งต่อไปนี้

```powershell
npm.cmd run typeorm -- migration:run
npm.cmd run seed
npm.cmd run start:dev
```

เปิด [หน้า Sign in](http://localhost:3000/auth/login) แล้วใช้ `ADMIN_SEED_EMAIL` กับ `ADMIN_SEED_PASSWORD` ที่ตั้งไว้ ลองสร้างบัญชีพนักงานหนึ่งบัญชี จากนั้นออกจากระบบและเข้าใหม่ด้วยบัญชีนั้นเพื่อดูว่าเมนูเปลี่ยนตามบทบาทอย่างไร

Migration สร้างและอัปเดตตาราง ส่วน seed สร้างบัญชีตั้งต้น หากรัน seed ซ้ำด้วยอีเมล Admin เดิม บัญชีและรหัสผ่านเดิมจะยังใช้เหมือนเดิม

## โครงสร้างโปรเจกต์

| ตำแหน่ง | หน้าที่ |
| --- | --- |
| `src/auth/` | เข้าสู่ระบบ ออกจากระบบ และสร้างบัญชีพนักงาน |
| `src/workspace/` | Dashboard หน้าจัดการข้อมูล และการตรวจสิทธิ์ |
| `src/database/` | Entity, migration และ seed |
| `views/` | เทมเพลต EJS ของหน้าเว็บ |
| `public/` | CSS และ JavaScript ฝั่งเบราว์เซอร์ |
| `docker-compose.yml` | ตั้งค่า PostgreSQL และ volume เก็บข้อมูล |

## ทำงานร่วมกัน

เริ่มงานจาก `main` ล่าสุด แยก branch ตามฟีเจอร์ แล้วเปิด Pull Request ให้เพื่อนตรวจ ตัวอย่างเช่น Frontend ทำหน้าเพิ่มลูกค้าใน `views/` และ `public/` ส่วน Backend ทำ `POST /customers` ใน `src/` ทั้งคู่ตกลงกันก่อนว่าฟอร์มจะส่ง `name`, `phone` และ `email` แล้วลองบันทึกจริงก่อนรวมงานเข้า `main`
