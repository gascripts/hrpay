import { query, withTransaction } from "./db";

declare global {
  var __hrSchemaInitialized: boolean | undefined;
  var __hrSchemaInitPromise: Promise<void> | undefined;
}

export async function ensureDatabaseInitialized(): Promise<void> {
  if (globalThis.__hrSchemaInitialized) return;
  if (globalThis.__hrSchemaInitPromise) return globalThis.__hrSchemaInitPromise;

  globalThis.__hrSchemaInitPromise = (async () => {
    // Fast read-only check: skip heavy DDL locks on Vercel cold starts if schema is already up to date
    try {
      const chk = await query<{ cnt: number }>(`
        SELECT COUNT(*)::int AS cnt
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (
            (table_name = 'employees' AND column_name = 'admin_permissions')
            OR (table_name = 'employees' AND column_name = 'allow_fingerprint')
            OR (table_name = 'attendance_logs' AND column_name = 'has_photo')
            OR (table_name = 'companies' AND column_name = 'default_weekly_off_days')
          )
      `);
      if ((chk.rows[0]?.cnt ?? 0) >= 4) {
        globalThis.__hrSchemaInitialized = true;
        return;
      }
    } catch {
      // Proceed to full migration
    }

    await withTransaction(async (client) => {
      // Serialize concurrent cold-start migrations to prevent PostgreSQL deadlocks
      await client.query(`SELECT pg_advisory_xact_lock(72839401)`);

      await client.query(`
        CREATE TABLE IF NOT EXISTS shifts (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          code TEXT UNIQUE NOT NULL,
          shift_type TEXT NOT NULL DEFAULT 'morning',
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL,
          grace_minutes INTEGER NOT NULL DEFAULT 15,
          early_leave_alert_minutes INTEGER NOT NULL DEFAULT 15,
          shift_allowance NUMERIC(10,2) NOT NULL DEFAULT 0,
          is_active BOOLEAN NOT NULL DEFAULT TRUE
        );

        CREATE TABLE IF NOT EXISTS departments (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          code TEXT UNIQUE NOT NULL,
          default_shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
          verification_mode TEXT NOT NULL DEFAULT 'both',
          device_policy TEXT NOT NULL DEFAULT 'strict',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS geofence_locations (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          address TEXT NOT NULL DEFAULT '',
          latitude DOUBLE PRECISION NOT NULL,
          longitude DOUBLE PRECISION NOT NULL,
          radius_meters INTEGER NOT NULL DEFAULT 200,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS employees (
          id SERIAL PRIMARY KEY,
          emp_code TEXT UNIQUE NOT NULL,
          full_name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'employee',
          department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
          position TEXT NOT NULL DEFAULT '',
          hire_date DATE NOT NULL DEFAULT CURRENT_DATE,
          base_salary NUMERIC(12,2) NOT NULL DEFAULT 25000,
          hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 150,
          shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
          verification_mode TEXT NOT NULL DEFAULT 'inherit',
          allow_fingerprint BOOLEAN NOT NULL DEFAULT true,
          device_policy TEXT NOT NULL DEFAULT 'inherit',
          registered_device_id TEXT,
          registered_device_name TEXT,
          annual_leave_quota NUMERIC(6,2) NOT NULL DEFAULT 10,
          sick_leave_quota NUMERIC(6,2) NOT NULL DEFAULT 30,
          personal_leave_quota NUMERIC(6,2) NOT NULL DEFAULT 6,
          accumulated_holiday_quota NUMERIC(6,2) NOT NULL DEFAULT 3,
          special_leave_quota NUMERIC(6,2) NOT NULL DEFAULT 2,
          avatar_color TEXT NOT NULL DEFAULT '#6366f1',
          status TEXT NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS employee_locations (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
          department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
          location_id INTEGER NOT NULL REFERENCES geofence_locations(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS attendance_logs (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          work_date DATE NOT NULL DEFAULT CURRENT_DATE,
          session_number INTEGER NOT NULL DEFAULT 1,
          session_label TEXT NOT NULL DEFAULT 'เช้า',
          action_type TEXT NOT NULL,
          timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          status TEXT NOT NULL DEFAULT 'on_time',
          late_minutes INTEGER NOT NULL DEFAULT 0,
          early_leave_minutes INTEGER NOT NULL DEFAULT 0,
          latitude DOUBLE PRECISION,
          longitude DOUBLE PRECISION,
          location_id INTEGER REFERENCES geofence_locations(id) ON DELETE SET NULL,
          location_name TEXT,
          distance_meters INTEGER,
          photo_data_url TEXT,
          photo_hash TEXT,
          device_id TEXT,
          device_name TEXT,
          device_mismatch BOOLEAN NOT NULL DEFAULT FALSE,
          notes TEXT DEFAULT '',
          approved_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
          idempotency_key TEXT UNIQUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_attendance_emp_date ON attendance_logs(employee_id, work_date DESC);
        CREATE INDEX IF NOT EXISTS idx_attendance_photo_hash ON attendance_logs(photo_hash);

        CREATE TABLE IF NOT EXISTS holidays (
          id SERIAL PRIMARY KEY,
          holiday_date DATE NOT NULL,
          name TEXT NOT NULL,
          holiday_type TEXT NOT NULL DEFAULT 'company',
          employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
          is_paid BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS leave_types (
          id SERIAL PRIMARY KEY,
          code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          unit TEXT NOT NULL DEFAULT 'day',
          default_quota NUMERIC(6,2) NOT NULL DEFAULT 6,
          is_paid BOOLEAN NOT NULL DEFAULT TRUE,
          color TEXT NOT NULL DEFAULT '#3b82f6'
        );

        CREATE TABLE IF NOT EXISTS leave_requests (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          leave_type_code TEXT NOT NULL,
          leave_type_name TEXT NOT NULL,
          unit TEXT NOT NULL DEFAULT 'day',
          start_date DATE NOT NULL,
          end_date DATE NOT NULL,
          start_time TEXT,
          end_time TEXT,
          amount NUMERIC(6,2) NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          reviewed_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
          reviewed_at TIMESTAMPTZ,
          review_note TEXT DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS payroll_settings (
          id INTEGER PRIMARY KEY DEFAULT 1,
          sso_rate NUMERIC(5,4) NOT NULL DEFAULT 0.05,
          sso_max_wage NUMERIC(10,2) NOT NULL DEFAULT 15000,
          pvd_rate NUMERIC(5,4) NOT NULL DEFAULT 0.03,
          tax_rate NUMERIC(5,4) NOT NULL DEFAULT 0.03,
          ot_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.5,
          holiday_ot_multiplier NUMERIC(4,2) NOT NULL DEFAULT 2.0,
          late_deduction_per_minute NUMERIC(8,2) NOT NULL DEFAULT 5,
          absent_deduction_per_day NUMERIC(8,2) NOT NULL DEFAULT 800,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS payroll_records (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          period_month TEXT NOT NULL,
          base_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
          work_days INTEGER NOT NULL DEFAULT 0,
          total_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
          late_minutes INTEGER NOT NULL DEFAULT 0,
          absent_days INTEGER NOT NULL DEFAULT 0,
          shift_allowance NUMERIC(10,2) NOT NULL DEFAULT 0,
          ot_pay NUMERIC(10,2) NOT NULL DEFAULT 0,
          bonus NUMERIC(10,2) NOT NULL DEFAULT 0,
          other_allowance NUMERIC(10,2) NOT NULL DEFAULT 0,
          late_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
          absent_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
          sso_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
          pvd_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
          tax_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
          other_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
          net_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'draft',
          generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(employee_id, period_month)
        );

        CREATE TABLE IF NOT EXISTS document_requests (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          doc_type TEXT NOT NULL,
          purpose TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'ready',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'info',
          is_read BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      // Seed only if shifts table is empty
      const { rows: existingShifts } = await client.query(`SELECT COUNT(*)::int AS cnt FROM shifts`);
      if (existingShifts[0].cnt === 0) {
        await client.query(`
          INSERT INTO shifts (name, code, shift_type, start_time, end_time, grace_minutes, early_leave_alert_minutes, shift_allowance)
          VALUES
            ('กะเช้ามาตรฐาน (08:30 - 17:30)', 'SHIFT-MORNING', 'morning', '08:30', '17:30', 15, 15, 0),
            ('กะบ่าย/กลางวัน (13:00 - 22:00)', 'SHIFT-AFTERNOON', 'afternoon', '13:00', '22:00', 15, 15, 150),
            ('กะดึก (22:00 - 07:00)', 'SHIFT-NIGHT', 'night', '22:00', '07:00', 15, 15, 300),
            ('Work From Home (09:00 - 18:00)', 'SHIFT-WFH', 'wfh', '09:00', '18:00', 20, 15, 0),
            ('กะยืดหยุ่น (Flexible 09:30 - 18:30)', 'SHIFT-FLEX', 'flexible', '09:30', '18:30', 30, 15, 0);
        `);

        await client.query(`
          INSERT INTO departments (name, code, default_shift_id, verification_mode, device_policy)
          VALUES
            ('ฝ่ายบุคคลและบริหาร (HR & Admin)', 'DEPT-HR', 1, 'both', 'strict'),
            ('ฝ่ายพัฒนาซอฟต์แวร์ (Tech & Product)', 'DEPT-TECH', 4, 'gps', 'warn'),
            ('ฝ่ายปฏิบัติการและบริการ (Operations)', 'DEPT-OPS', 1, 'both', 'strict'),
            ('ฝ่ายการตลาดและครีเอทีฟ (Marketing)', 'DEPT-MKT', 5, 'photo', 'any');
        `);

        await client.query(`
          INSERT INTO geofence_locations (name, address, latitude, longitude, radius_meters)
          VALUES
            ('สำนักงานใหญ่ อโศก (HQ Asoke)', '21 ถนนอโศกมนตรี แขวงคลองเตยเหนือ เขตวัฒนา กทม.', 13.736717, 100.560318, 300),
            ('สาขาสยามสแควร์ (Siam Hub)', '388 ถนนพระราม 1 แขวงปทุมวัน กทม.', 13.746241, 100.534740, 250),
            ('ศูนย์ปฏิบัติการบางนา (Bangna Hub)', '587 ถนนเทพรัตน เขตบางนา กทม.', 13.668217, 100.634598, 400);
        `);

        await client.query(`
          INSERT INTO employees (emp_code, full_name, email, phone, role, department_id, position, hire_date, base_salary, hourly_rate, shift_id, verification_mode, device_policy, annual_leave_quota, sick_leave_quota, personal_leave_quota, accumulated_holiday_quota, special_leave_quota, avatar_color)
          VALUES
            ('HR-001', 'พิมลพรรณ รัตนากร (HR Manager)', 'pimolpan@hrpays.app', '081-234-5678', 'hr', 1, 'People & Payroll Lead', '2021-03-15', 55000, 320, 1, 'both', 'strict', 12, 30, 6, 4, 2, '#ec4899'),
            ('EMP-101', 'ธนกฤต วัฒนชัย (Senior Dev)', 'thanakrit@hrpays.app', '089-111-2233', 'employee', 2, 'Full-Stack Developer', '2022-06-01', 48000, 280, 4, 'inherit', 'warn', 10, 30, 6, 3, 2, '#6366f1'),
            ('EMP-102', 'ณัฐิดา สุขสวัสดิ์ (UX Designer)', 'nattida@hrpays.app', '086-444-5566', 'employee', 4, 'Product Designer', '2023-01-10', 38000, 220, 5, 'inherit', 'any', 10, 30, 6, 2, 2, '#f59e0b'),
            ('EMP-103', 'ศุภชัย เจริญผล (Ops Specialist)', 'supachai@hrpays.app', '082-777-8899', 'employee', 3, 'Operations Coordinator', '2020-11-20', 32000, 185, 1, 'both', 'strict', 12, 30, 6, 5, 3, '#10b981'),
            ('EMP-104', 'กัญญารัตน์ มณีโชติ (Night Ops)', 'kanyarat@hrpays.app', '084-999-0011', 'employee', 3, 'Night Shift Supervisor', '2024-02-01', 30000, 175, 3, 'both', 'strict', 8, 30, 6, 1, 2, '#8b5cf6');
        `);

        // Assign allowed locations (both per department and per individual)
        await client.query(`
          INSERT INTO employee_locations (employee_id, department_id, location_id)
          VALUES
            (NULL, 1, 1),
            (NULL, 2, 1),
            (NULL, 2, 2),
            (NULL, 3, 1),
            (NULL, 3, 3),
            (2, NULL, 3),
            (3, NULL, 1),
            (3, NULL, 2);
        `);

        await client.query(`
          INSERT INTO leave_types (code, name, unit, default_quota, is_paid, color)
          VALUES
            ('annual', 'ลาพักร้อน (Annual Leave)', 'day', 10, TRUE, '#06b6d4'),
            ('sick', 'ลาป่วย (Sick Leave)', 'day', 30, TRUE, '#f43f5e'),
            ('personal', 'ลากิจ (Personal Leave)', 'hour', 48, TRUE, '#8b5cf6'),
            ('accumulated', 'วันหยุดสะสม (Accumulated Holiday)', 'day', 3, TRUE, '#10b981'),
            ('special', 'วันหยุดพิเศษ (Special Leave)', 'day', 2, TRUE, '#f59e0b'),
            ('maternity', 'ลาคลอดบุตร (สำหรับพนักงานหญิง)', 'day', 98, TRUE, '#ec4899'),
            ('ordination', 'ลาบวช / ลาประกอบพิธีทางศาสนา', 'day', 15, TRUE, '#f97316'),
            ('training', 'ลาเพื่อฝึกอบรมหรือสัมมนา', 'day', 5, TRUE, '#3b82f6'),
            ('unpaid', 'ลาไม่รับค่าจ้าง (Leave Without Pay)', 'day', 30, FALSE, '#64748b');
        `);

        await client.query(`
          INSERT INTO holidays (holiday_date, name, holiday_type, is_paid)
          VALUES
            ('2026-01-01', 'วันขึ้นปีใหม่', 'labor_law', TRUE),
            ('2026-04-13', 'วันสงกรานต์', 'labor_law', TRUE),
            ('2026-05-01', 'วันแรงงานแห่งชาติ', 'labor_law', TRUE),
            ('2026-12-05', 'วันพ่อแห่งชาติ', 'labor_law', TRUE),
            ('2026-12-10', 'วันรัฐธรรมนูญ', 'annual', TRUE),
            ('2026-12-25', 'วันหยุดพิเศษบริษัท (Company Townhall & Party)', 'special', TRUE),
            ('2026-12-31', 'วันสิ้นปี', 'company', TRUE);
        `);

        await client.query(`
          INSERT INTO payroll_settings (id, sso_rate, sso_max_wage, pvd_rate, tax_rate, ot_multiplier, holiday_ot_multiplier, late_deduction_per_minute, absent_deduction_per_day)
          VALUES (1, 0.05, 15000, 0.03, 0.03, 1.5, 2.0, 5, 800)
          ON CONFLICT (id) DO NOTHING;
        `);

        // Seed some recent attendance logs for visual charts
        await client.query(`
          INSERT INTO attendance_logs (employee_id, work_date, session_number, session_label, action_type, timestamp, status, late_minutes, early_leave_minutes, location_id, location_name, distance_meters, device_id, device_name, notes)
          VALUES
            (2, CURRENT_DATE - INTERVAL '2 days', 1, 'เช้า', 'check_in', (CURRENT_DATE - INTERVAL '2 days') + TIME '08:28:00', 'on_time', 0, 0, 1, 'สำนักงานใหญ่ อโศก (HQ Asoke)', 45, 'dev-demo-101', 'Chrome on Windows', 'เข้างานปกติ'),
            (2, CURRENT_DATE - INTERVAL '2 days', 1, 'เย็น', 'check_out', (CURRENT_DATE - INTERVAL '2 days') + TIME '17:35:00', 'on_time', 0, 0, 1, 'สำนักงานใหญ่ อโศก (HQ Asoke)', 50, 'dev-demo-101', 'Chrome on Windows', 'เลิกงานปกติ'),
            (2, CURRENT_DATE - INTERVAL '1 day', 1, 'เช้า', 'check_in', (CURRENT_DATE - INTERVAL '1 day') + TIME '09:12:00', 'late', 12, 0, 2, 'สาขาสยามสแควร์ (Siam Hub)', 80, 'dev-demo-101', 'Chrome on Windows', 'รถติดสายเล็กน้อย'),
            (2, CURRENT_DATE - INTERVAL '1 day', 1, 'เย็น', 'check_out', (CURRENT_DATE - INTERVAL '1 day') + TIME '18:10:00', 'on_time', 0, 0, 2, 'สาขาสยามสแควร์ (Siam Hub)', 75, 'dev-demo-101', 'Chrome on Windows', ''),
            (3, CURRENT_DATE - INTERVAL '1 day', 1, 'WFH', 'check_in', (CURRENT_DATE - INTERVAL '1 day') + TIME '09:20:00', 'wfh', 0, 0, NULL, 'Work From Home', 0, 'dev-demo-102', 'Safari on macOS', 'ทำงานที่บ้าน'),
            (4, CURRENT_DATE - INTERVAL '1 day', 1, 'เช้า', 'check_in', (CURRENT_DATE - INTERVAL '1 day') + TIME '08:25:00', 'on_time', 0, 0, 3, 'ศูนย์ปฏิบัติการบางนา (Bangna Hub)', 32, 'dev-demo-103', 'Mobile PWA', '');
        `);

        // Seed sample leave requests
        await client.query(`
          INSERT INTO leave_requests (employee_id, leave_type_code, leave_type_name, unit, start_date, end_date, start_time, end_time, amount, reason, status)
          VALUES
            (2, 'personal', 'ลากิจ (Personal Leave)', 'hour', CURRENT_DATE + INTERVAL '2 days', CURRENT_DATE + INTERVAL '2 days', '13:00', '17:00', 4, 'ติดต่อทำเอกสารราชการช่วงบ่าย', 'pending'),
            (3, 'annual', 'ลาพักร้อน (Annual Leave)', 'day', CURRENT_DATE + INTERVAL '5 days', CURRENT_DATE + INTERVAL '6 days', NULL, NULL, 2, 'พักผ่อนต่างจังหวัดกับครอบครัว', 'pending'),
            (4, 'sick', 'ลาป่วย (Sick Leave)', 'day', CURRENT_DATE - INTERVAL '4 days', CURRENT_DATE - INTERVAL '4 days', NULL, NULL, 1, 'มีไข้สูง พักรักษาตัว', 'approved');
        `);

        // Seed sample notifications
        await client.query(`
          INSERT INTO notifications (employee_id, title, message, type)
          VALUES
            (NULL, 'ยินดีต้อนรับสู่ HRPay Pulse ✨', 'ระบบลงเวลา GPS + กล้องประทับเวลา และ Payroll อัตโนมัติพร้อมใช้งานแล้ว', 'success'),
            (1, 'มีคำขออนุมัติลาใหม่ 2 รายการ', 'ธนกฤต และ ณัฐิดา ส่งคำขอลารอการตรวจสอบจาก HR', 'info');
        `);
      }

      // Enterprise extensions (idempotent migrations)
      await client.query(`
        CREATE TABLE IF NOT EXISTS companies (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          code TEXT UNIQUE NOT NULL,
          tax_id TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE departments ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT '#6366f1';
        ALTER TABLE geofence_locations ADD COLUMN IF NOT EXISTS channel_type TEXT NOT NULL DEFAULT 'gps';
        ALTER TABLE geofence_locations ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;
        ALTER TABLE companies ADD COLUMN IF NOT EXISTS branch_code VARCHAR(20) NOT NULL DEFAULT '00000';
        ALTER TABLE companies ADD COLUMN IF NOT EXISTS branch_name VARCHAR(150) NOT NULL DEFAULT 'สำนักงานใหญ่';
        ALTER TABLE companies ADD COLUMN IF NOT EXISTS default_weekly_off_days TEXT NOT NULL DEFAULT 'เสาร์-อาทิตย์';
        ALTER TABLE companies ADD COLUMN IF NOT EXISTS parent_company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;
        ALTER TABLE attendance_logs ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;
        ALTER TABLE attendance_logs ADD COLUMN IF NOT EXISTS branch_name TEXT NOT NULL DEFAULT '';
        CREATE INDEX IF NOT EXISTS idx_attendance_company_date ON attendance_logs(company_id, work_date DESC);
        CREATE INDEX IF NOT EXISTS idx_attendance_emp_date ON attendance_logs(employee_id, work_date DESC);
        CREATE INDEX IF NOT EXISTS idx_employees_company ON employees(company_id);
        CREATE INDEX IF NOT EXISTS idx_employees_dept ON employees(department_id);
        CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status);
        CREATE INDEX IF NOT EXISTS idx_leave_emp_status ON leave_requests(employee_id, status);
        CREATE INDEX IF NOT EXISTS idx_ot_emp_status ON overtime_requests(employee_id, status);
        CREATE INDEX IF NOT EXISTS idx_notif_emp_read ON notifications(employee_id, is_read, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_payroll_emp_period ON payroll_records(employee_id, period_month DESC);
        ALTER TABLE payroll_settings ADD COLUMN IF NOT EXISTS attendance_bonus NUMERIC(10,2) NOT NULL DEFAULT 1000;

        ALTER TABLE employees ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS allow_fingerprint BOOLEAN NOT NULL DEFAULT true;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS emp_level TEXT NOT NULL DEFAULT 'Middle';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS employment_status TEXT NOT NULL DEFAULT 'active';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS manager_id INTEGER REFERENCES employees(id) ON DELETE SET NULL;
		ALTER TABLE employees ADD COLUMN IF NOT EXISTS custom_approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS pay_cycle TEXT NOT NULL DEFAULT 'monthly';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS position_allowance NUMERIC(10,2) NOT NULL DEFAULT 0;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS pin_code TEXT NOT NULL DEFAULT '123456';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS payslip_pin TEXT NOT NULL DEFAULT '123456';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS skills TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS education TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS time_bank_hours NUMERIC(6,2) NOT NULL DEFAULT 8;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS resign_effective_date DATE;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS resigned_at TIMESTAMPTZ;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS resign_reason TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS nickname TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS line_user_id TEXT UNIQUE;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS line_display_name TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS line_linked_at TIMESTAMPTZ;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS hr_level TEXT NOT NULL DEFAULT 'officer';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS admin_permissions JSONB NOT NULL DEFAULT '{}'::jsonb;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS custom_approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb;
        ALTER TABLE attendance_logs ADD COLUMN IF NOT EXISTS has_photo BOOLEAN;
        UPDATE attendance_logs SET has_photo = (LENGTH(COALESCE(photo_data_url, '')) > 0) WHERE has_photo IS NULL;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS maternity_leave_quota NUMERIC(5,1) NOT NULL DEFAULT 98;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS ordination_leave_quota NUMERIC(5,1) NOT NULL DEFAULT 15;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS training_leave_quota NUMERIC(5,1) NOT NULL DEFAULT 5;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS unpaid_leave_quota NUMERIC(5,1) NOT NULL DEFAULT 30;

        INSERT INTO leave_types (code, name, unit, default_quota, is_paid, color)
        VALUES
          ('maternity', 'ลาคลอดบุตร (สำหรับพนักงานหญิง)', 'day', 98, TRUE, '#ec4899'),
          ('ordination', 'ลาบวช / ลาประกอบพิธีทางศาสนา', 'day', 15, TRUE, '#f97316'),
          ('training', 'ลาเพื่อฝึกอบรมหรือสัมมนา', 'day', 5, TRUE, '#3b82f6'),
          ('unpaid', 'ลาไม่รับค่าจ้าง (Leave Without Pay)', 'day', 30, FALSE, '#64748b')
        ON CONFLICT (code) DO NOTHING;

        CREATE TABLE IF NOT EXISTS overtime_requests (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          ot_date DATE NOT NULL,
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL,
          hours NUMERIC(5,2) NOT NULL,
          reward_type TEXT NOT NULL DEFAULT 'pay',
          reason TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS time_bank_logs (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          action_type TEXT NOT NULL,
          hours NUMERIC(6,2) NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'approved',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS employee_passkeys (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          credential_id TEXT UNIQUE NOT NULL,
          public_key TEXT NOT NULL,
          counter BIGINT NOT NULL DEFAULT 0,
          device_name TEXT NOT NULL DEFAULT 'Mobile Device',
          transports JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_used_at TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS idx_passkey_emp ON employee_passkeys(employee_id);

        CREATE TABLE IF NOT EXISTS passkey_challenges (
          id SERIAL PRIMARY KEY,
          challenge_key TEXT UNIQUE NOT NULL,
          challenge TEXT NOT NULL,
          employee_id INTEGER,
          expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '5 minutes')
        );

        CREATE TABLE IF NOT EXISTS line_settings (
          id INTEGER PRIMARY KEY DEFAULT 1,
          channel_access_token TEXT NOT NULL DEFAULT '',
          channel_secret TEXT NOT NULL DEFAULT '',
          login_channel_id TEXT NOT NULL DEFAULT '',
          login_channel_secret TEXT NOT NULL DEFAULT '',
          liff_id TEXT NOT NULL DEFAULT '',
          safety_cap INTEGER NOT NULL DEFAULT 20,
          notify_employee_mode TEXT NOT NULL DEFAULT 'pwa_first',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        INSERT INTO line_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

        CREATE TABLE IF NOT EXISTS line_link_tokens (
          token TEXT PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '5 minutes')
        );

        CREATE TABLE IF NOT EXISTS line_pending_actions (
          line_user_id TEXT PRIMARY KEY,
          action_type TEXT NOT NULL,
          ref_id INTEGER NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes')
        );

        CREATE TABLE IF NOT EXISTS line_push_logs (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
          line_user_id TEXT NOT NULL DEFAULT '',
          event_type TEXT NOT NULL DEFAULT 'leave_notify',
          status TEXT NOT NULL DEFAULT 'sent',
          error_message TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_line_push_logs_created ON line_push_logs(created_at DESC);

        CREATE TABLE IF NOT EXISTS expense_claims (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          category TEXT NOT NULL,
          amount NUMERIC(10,2) NOT NULL,
          expense_date DATE NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          policy_limit NUMERIC(10,2) NOT NULL DEFAULT 5000,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS shift_rosters (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          roster_date DATE NOT NULL,
          shift_id INTEGER NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
          UNIQUE(employee_id, roster_date)
        );

        CREATE TABLE IF NOT EXISTS shift_swaps (
          id SERIAL PRIMARY KEY,
          requester_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          target_employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          swap_date DATE NOT NULL,
          current_shift_code TEXT NOT NULL,
          requested_shift_code TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS announcements (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'news',
          is_popup BOOLEAN NOT NULL DEFAULT FALSE,
          created_by TEXT NOT NULL DEFAULT 'HR Team',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS company_policies (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '',
          attachment_url TEXT NOT NULL DEFAULT '',
          acknowledged_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS employee_documents (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          doc_name TEXT NOT NULL,
          category TEXT NOT NULL,
          expiry_date DATE,
          status TEXT NOT NULL DEFAULT 'valid',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS hr_actions (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          action_type TEXT NOT NULL,
          old_value TEXT NOT NULL DEFAULT '',
          new_value TEXT NOT NULL DEFAULT '',
          effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
          actor_name TEXT NOT NULL DEFAULT 'HR Admin',
          note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS warning_letters (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          severity TEXT NOT NULL DEFAULT 'written_1',
          subject TEXT NOT NULL,
          details TEXT NOT NULL DEFAULT '',
          corrective_action TEXT NOT NULL DEFAULT '',
          issued_date DATE NOT NULL DEFAULT CURRENT_DATE,
          status TEXT NOT NULL DEFAULT 'issued'
        );

        CREATE TABLE IF NOT EXISTS employee_loans (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          principal_amount NUMERIC(12,2) NOT NULL,
          monthly_installment NUMERIC(10,2) NOT NULL,
          remaining_balance NUMERIC(12,2) NOT NULL,
          interest_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS daily_moods (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          mood_emoji TEXT NOT NULL,
          mood_label TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          mood_date DATE NOT NULL DEFAULT CURRENT_DATE,
          UNIQUE(employee_id, mood_date)
        );

        CREATE TABLE IF NOT EXISTS kpi_evaluations (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          period TEXT NOT NULL,
          kpi_title TEXT NOT NULL,
          target_score NUMERIC(5,2) NOT NULL DEFAULT 100,
          actual_score NUMERIC(5,2) NOT NULL DEFAULT 85,
          competency_score NUMERIC(5,2) NOT NULL DEFAULT 4.2,
          idp_goal TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'submitted'
        );

        CREATE TABLE IF NOT EXISTS job_postings (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          department_name TEXT NOT NULL,
          employment_type TEXT NOT NULL DEFAULT 'Full-time',
          location TEXT NOT NULL DEFAULT 'Bangkok (Hybrid)',
          salary_range TEXT NOT NULL DEFAULT '35,000 - 55,000',
          description TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'open',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS job_applicants (
          id SERIAL PRIMARY KEY,
          job_id INTEGER NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          skills TEXT NOT NULL DEFAULT '',
          experience_years INTEGER NOT NULL DEFAULT 2,
          ai_match_score INTEGER NOT NULL DEFAULT 85,
          stage TEXT NOT NULL DEFAULT 'applied',
          interview_date TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id SERIAL PRIMARY KEY,
          actor_name TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          action TEXT NOT NULL,
          old_data TEXT NOT NULL DEFAULT '',
          new_data TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- Shift & Break / Flexible Attendance Extensions
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS is_no_shift BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS break_mode TEXT NOT NULL DEFAULT 'fixed';
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS break_start_time TEXT NOT NULL DEFAULT '12:00';
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS break_end_time TEXT NOT NULL DEFAULT '13:00';
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS break_minutes INTEGER NOT NULL DEFAULT 60;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS allow_multiple_sessions BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE shifts ADD COLUMN IF NOT EXISTS work_periods TEXT NOT NULL DEFAULT '08:30-12:00, 13:00-17:30';

        -- Probation Extensions on Employees
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS probation_days INTEGER NOT NULL DEFAULT 119;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS probation_end_date DATE;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS probation_status TEXT NOT NULL DEFAULT 'passed';

        -- Comprehensive HR Employee Profile Extensions
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS national_id TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS birth_date DATE;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS gender TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS work_location_name TEXT NOT NULL DEFAULT 'สำนักงานใหญ่ อโศก (HQ)';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS weekly_off_days TEXT NOT NULL DEFAULT 'เสาร์-อาทิตย์';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS attendance_channel TEXT NOT NULL DEFAULT 'mobile_gps';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_name TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS bank_account_no TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS sso_number TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS tax_allowance_amount NUMERIC(10,2) NOT NULL DEFAULT 60000;
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS profile_photo_url TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS attachment_notes TEXT NOT NULL DEFAULT '';
        ALTER TABLE employees ADD COLUMN IF NOT EXISTS attachments_json JSONB NOT NULL DEFAULT '{}'::jsonb;

        -- Department Sub-department Extensions
        ALTER TABLE departments ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES departments(id) ON DELETE SET NULL;
        ALTER TABLE departments ADD COLUMN IF NOT EXISTS sub_code TEXT NOT NULL DEFAULT '';

        -- Employee Code Format Config
        CREATE TABLE IF NOT EXISTS emp_code_config (
          id INTEGER PRIMARY KEY DEFAULT 1,
          pattern TEXT NOT NULL DEFAULT 'DR-{DEPT}-{MMYY}-{SEQ}',
          seq_digits INTEGER NOT NULL DEFAULT 4,
          next_seq INTEGER NOT NULL DEFAULT 1,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        INSERT INTO emp_code_config (id, pattern, seq_digits, next_seq)
        VALUES (1, 'DR-{DEPT}-{MMYY}-{SEQ}', 4, 1)
        ON CONFLICT (id) DO NOTHING;

        -- Multi-level Approval Chain Columns on Requests
        ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS current_step INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS total_steps INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb;

        ALTER TABLE overtime_requests ADD COLUMN IF NOT EXISTS current_step INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE overtime_requests ADD COLUMN IF NOT EXISTS total_steps INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE overtime_requests ADD COLUMN IF NOT EXISTS approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb;

        ALTER TABLE expense_claims ADD COLUMN IF NOT EXISTS current_step INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE expense_claims ADD COLUMN IF NOT EXISTS total_steps INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE expense_claims ADD COLUMN IF NOT EXISTS approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb;

        ALTER TABLE shift_swaps ADD COLUMN IF NOT EXISTS current_step INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE shift_swaps ADD COLUMN IF NOT EXISTS total_steps INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE shift_swaps ADD COLUMN IF NOT EXISTS approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb;

        -- Payroll Pay Cycle & Offsite Allowance Extensions
        ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS offsite_allowance NUMERIC(10,2) NOT NULL DEFAULT 0;
        ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS pay_cycle TEXT NOT NULL DEFAULT 'monthly';
-- Multi-level Approval Chain Columns on Requests
        ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS leave_type_id INTEGER REFERENCES leave_types(id) ON DELETE SET NULL;
        ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS current_step INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS total_steps INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb;

        UPDATE leave_requests lr
        SET leave_type_id = lt.id
        FROM leave_types lt
        WHERE lr.leave_type_id IS NULL
          AND LOWER(lr.leave_type_code) = LOWER(lt.code);
        -- Approval Workflows Config
        CREATE TABLE IF NOT EXISTS approval_workflows (
          id SERIAL PRIMARY KEY,
          request_type TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          steps_config JSONB NOT NULL DEFAULT '[]'::jsonb,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- Allowance & Offsite Rules
        CREATE TABLE IF NOT EXISTS allowance_rules (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          rule_type TEXT NOT NULL DEFAULT 'offsite_day',
          min_hours NUMERIC(5,2) NOT NULL DEFAULT 4,
          amount NUMERIC(10,2) NOT NULL DEFAULT 300,
          is_overnight BOOLEAN NOT NULL DEFAULT FALSE,
          description TEXT NOT NULL DEFAULT '',
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- Offsite & Allowance Requests
        CREATE TABLE IF NOT EXISTS offsite_requests (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          request_type TEXT NOT NULL DEFAULT 'offsite_day',
          destination TEXT NOT NULL DEFAULT '',
          start_datetime TIMESTAMPTZ NOT NULL,
          end_datetime TIMESTAMPTZ NOT NULL,
          total_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
          is_overnight BOOLEAN NOT NULL DEFAULT FALSE,
          allowance_rule_id INTEGER REFERENCES allowance_rules(id) ON DELETE SET NULL,
          allowance_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
          checkin_lat DOUBLE PRECISION,
          checkin_lng DOUBLE PRECISION,
          checkout_lat DOUBLE PRECISION,
          checkout_lng DOUBLE PRECISION,
          reason TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending',
          current_step INTEGER NOT NULL DEFAULT 1,
          total_steps INTEGER NOT NULL DEFAULT 1,
          approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- Customizable Evaluation Templates
        CREATE TABLE IF NOT EXISTS evaluation_templates (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          target_type TEXT NOT NULL DEFAULT 'probation',
          passing_score NUMERIC(5,2) NOT NULL DEFAULT 70,
          criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- Probation Evaluations
        CREATE TABLE IF NOT EXISTS probation_evaluations (
          id SERIAL PRIMARY KEY,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          template_id INTEGER REFERENCES evaluation_templates(id) ON DELETE SET NULL,
          template_name TEXT NOT NULL DEFAULT '',
          evaluator_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
          evaluator_name TEXT NOT NULL DEFAULT '',
          scores JSONB NOT NULL DEFAULT '{}'::jsonb,
          total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
          outcome TEXT NOT NULL DEFAULT 'passed',
          extend_days INTEGER NOT NULL DEFAULT 0,
          feedback TEXT NOT NULL DEFAULT '',
          evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      const { rows: compCount } = await client.query(`SELECT COUNT(*)::int AS cnt FROM companies`);
      if (compCount[0].cnt === 0) {
        await client.query(`
          INSERT INTO companies (name, code, tax_id, address)
          VALUES
            ('เอ็มพรีโอ เทค จำกัด (HQ)', 'EMP-HQ', '0105564001122', '21 ถ.อโศกมนตรี วัฒนา กรุงเทพฯ'),
            ('เอ็มพรีโอ โซลูชั่นส์ จำกัด (Sub)', 'EMP-SUB', '0105565009988', '388 ถ.พระราม 1 ปทุมวัน กรุงเทพฯ');
        `);

        await client.query(`UPDATE departments SET company_id = 1 WHERE company_id IS NULL;`);
        await client.query(`UPDATE employees SET company_id = 1, skills = 'TypeScript, Next.js, Leadership', education = 'ปริญญาตรี วิศวกรรมศาสตร์' WHERE company_id IS NULL;`);
        await client.query(`UPDATE shifts SET color = CASE shift_type WHEN 'morning' THEN '#6366f1' WHEN 'afternoon' THEN '#f97316' WHEN 'night' THEN '#ec4899' WHEN 'wfh' THEN '#10b981' ELSE '#eab308' END;`);

        await client.query(`UPDATE employees SET role = 'hr' WHERE emp_code = 'HR-001';`);
        // Add Manager & Admin users for complete RBAC testing
        await client.query(`
          INSERT INTO employees (emp_code, full_name, email, phone, role, emp_level, employment_status, company_id, department_id, position, hire_date, base_salary, hourly_rate, position_allowance, shift_id, verification_mode, device_policy, pin_code, payslip_pin, skills, education, avatar_color)
          VALUES
            ('MGR-001', 'ชัยสรณ์ เกษมณี (Manager)', 'chaisorn@hrpays.app', '081-555-7788', 'manager', 'C Level', 'active', 1, 2, 'Engineering Manager', '2020-01-15', 85000, 480, 5000, 1, 'gps', 'warn', '123456', '123456', 'System Architecture, Team Lead', 'ปริญญาโท MBA', '#f97316'),
            ('ADM-001', 'อภิรดี กิติสังวรณ์ (System Admin)', 'admin@hrpays.app', '081-999-8877', 'admin', 'Executive', 'active', 1, 1, 'System Administrator', '2019-08-01', 75000, 420, 4000, 1, 'none', 'any', '123456', '123456', 'Security ISO 29110, Cloud Ops', 'ปริญญาโท IT Security', '#0f172a')
          ON CONFLICT (emp_code) DO NOTHING;
        `);

        await client.query(`
          INSERT INTO overtime_requests (employee_id, ot_date, start_time, end_time, hours, reward_type, reason, status)
          VALUES
            (2, CURRENT_DATE, '18:00', '20:30', 2.5, 'pay', 'Deploy ระบบ Payroll รอบปลายเดือน', 'pending'),
            (3, CURRENT_DATE - INTERVAL '1 day', '18:30', '20:30', 2, 'time_bank', 'ออกแบบ UI Dashboard เพิ่มเติม', 'approved');

          INSERT INTO expense_claims (employee_id, category, amount, expense_date, description, policy_limit, status)
          VALUES
            (2, 'ค่าเดินทาง / ทางด่วน', 650, CURRENT_DATE, 'เดินทางพบลูกค้าสาขาสยาม (ค่าทางด่วน + จอดรถ)', 2000, 'pending'),
            (4, 'อุปกรณ์สำนักงาน', 1200, CURRENT_DATE - INTERVAL '2 days', 'ซื้ออุปกรณ์ทำความสะอาดจุดสแกน', 3000, 'approved');

          INSERT INTO announcements (title, content, category, is_popup, created_by)
          VALUES
            ('ประกาศเปิดใช้งานระบบลงเวลา & Payroll เวอร์ชันใหม่ ✨', 'พนักงานสามารถขอ OT, สะสมเวลา, เบิกค่าใช้จ่าย และดาวน์โหลดสลิปเงินเดือนผ่าน PIN 6 หลักได้แล้ววันนี้', 'popup', TRUE, 'HR & People Team'),
            ('กำหนดการตรวจสุขภาพประจำปี 2026', 'กรุณาจองคิวตรวจสุขภาพภายในวันที่ 20 ของเดือนนี้ผ่านศูนย์เอกสารพนักงาน', 'news', FALSE, 'HR & People Team');

          INSERT INTO company_policies (title, category, summary, attachment_url, acknowledged_count)
          VALUES
            ('นโยบายการทำงานแบบ Hybrid & WFH 2026', 'การทำงาน', 'พนักงานสามารถ WFH ได้สัปดาห์ละ 2 วันโดยลงเวลาผ่านระบบกล้องประทับเวลา', 'https://hrpays.firebaseapp.com/policies/hybrid', 5),
            ('นโยบายความปลอดภัยข้อมูล ISO 29110 & PIN', 'ความปลอดภัย', 'ห้ามเปิดเผย PIN 6 หลักและรหัสสลิปเงินเดือนแก่บุคคลอื่น', 'https://hrpays.firebaseapp.com/policies/security', 7);

          INSERT INTO employee_documents (employee_id, doc_name, category, expiry_date, status)
          VALUES
            (2, 'ใบรับรองผลตรวจสุขภาพประจำปี', 'สุขภาพ', CURRENT_DATE + INTERVAL '25 days', 'expiring'),
            (3, 'วุฒิการศึกษาปริญญาตรี', 'การศึกษา', NULL, 'valid'),
            (4, 'ใบอนุญาตขับขี่ส่วนบุคคล', 'ราชการ', CURRENT_DATE - INTERVAL '5 days', 'expired');

          INSERT INTO employee_loans (employee_id, principal_amount, monthly_installment, remaining_balance, interest_rate, status)
          VALUES
            (4, 24000, 2000, 18000, 0, 'active');

          INSERT INTO kpi_evaluations (employee_id, period, kpi_title, target_score, actual_score, competency_score, idp_goal, status)
          VALUES
            (2, 'Q4/2026', 'ส่งมอบระบบ HR & Payroll ตรงเวลา 100%', 100, 95, 4.6, 'เรียนรู้ Next.js 16 & Cloud Architecture', 'approved'),
            (3, 'Q4/2026', 'คะแนนความพึงพอใจ UX/UI > 90%', 90, 92, 4.5, 'Design System Accessibility', 'submitted');

          INSERT INTO job_postings (title, department_name, employment_type, location, salary_range, description, status)
          VALUES
            ('Senior Frontend Engineer (Next.js)', 'ฝ่ายพัฒนาซอฟต์แวร์ (Tech & Product)', 'Full-time', 'อโศก / Hybrid', '50,000 - 80,000', 'พัฒนาแพลตฟอร์ม HR & Enterprise Web App ด้วย Next.js + TypeScript', 'open'),
            ('People Operations Specialist', 'ฝ่ายบุคคลและบริหาร (HR & Admin)', 'Full-time', 'สำนักงานใหญ่ อโศก', '32,000 - 45,000', 'ดูแลสวัสดิการ Payroll และ Onboarding พนักงานใหม่', 'open');

          INSERT INTO job_applicants (job_id, full_name, email, phone, skills, experience_years, ai_match_score, stage, interview_date)
          VALUES
            (1, 'ปุญญิศา วงศ์สุวรรณ', 'punyisa.dev@example.com', '085-222-3344', 'React, Next.js, TypeScript, Tailwind', 4, 94, 'interview', '2026-12-10 14:00'),
            (2, 'วรัญญา จิตต์งาม', 'waranya.hr@example.com', '083-666-7788', 'Payroll, SSO, Labor Law, Recruitment', 3, 89, 'testing', NULL);
        `);
      }

      // Seed Approval Workflows, Allowance Rules, Evaluation Templates (idempotent)
      const { rows: wfCount } = await client.query(`SELECT COUNT(*)::int AS cnt FROM approval_workflows`);
      if (wfCount[0].cnt === 0) {
        await client.query(`
          INSERT INTO approval_workflows (request_type, name, steps_config) VALUES
            ('leave', 'สายอนุมัติการลา (2 ขั้น: หัวหน้างาน -> HR)', '[{"step":1,"approver_type":"direct_manager","label":"หัวหน้างานโดยตรง"},{"step":2,"approver_type":"role","approver_role":"hr","label":"ฝ่ายบุคคล (HR)"}]'::jsonb),
            ('ot', 'สายอนุมัติโอที (2 ขั้น: หัวหน้างาน -> HR)', '[{"step":1,"approver_type":"direct_manager","label":"หัวหน้างานโดยตรง"},{"step":2,"approver_type":"role","approver_role":"hr","label":"ฝ่ายบุคคล (HR)"}]'::jsonb),
            ('expense', 'สายอนุมัติเบิกค่าใช้จ่าย (2 ขั้น: หัวหน้างาน -> HR/บัญชี)', '[{"step":1,"approver_type":"direct_manager","label":"หัวหน้างานโดยตรง"},{"step":2,"approver_type":"role","approver_role":"hr","label":"ฝ่ายบุคคล / บัญชี"}]'::jsonb),
            ('offsite', 'สายอนุมัติออกนอกสถานที่ & เบี้ยเลี้ยง (2 ขั้น)', '[{"step":1,"approver_type":"direct_manager","label":"หัวหน้างานโดยตรง"},{"step":2,"approver_type":"role","approver_role":"hr","label":"ฝ่ายบุคคล (HR)"}]'::jsonb),
            ('shift_swap', 'สายอนุมัติแลกกะ (1 ขั้น: หัวหน้างาน/HR)', '[{"step":1,"approver_type":"role","approver_role":"hr","label":"หัวหน้างาน / HR"}]'::jsonb)
          ON CONFLICT (request_type) DO NOTHING;
        `);
      }

      const { rows: ruleCount } = await client.query(`SELECT COUNT(*)::int AS cnt FROM allowance_rules`);
      if (ruleCount[0].cnt === 0) {
        await client.query(`
          INSERT INTO allowance_rules (name, rule_type, min_hours, amount, is_overnight, description) VALUES
            ('ค่าออกนอกสถานที่ (ไม่ค้างคืน >= 4 ชม.)', 'offsite_day', 4, 300, FALSE, 'ปฏิบัติงานนอกสถานที่ตั้งแต่ 4 ชั่วโมงขึ้นไป (ไป-กลับ)'),
            ('ค่าออกนอกสถานที่เต็มวัน (ไม่ค้างคืน >= 8 ชม.)', 'offsite_day', 8, 500, FALSE, 'ปฏิบัติงานนอกสถานที่เต็มวัน 8 ชั่วโมงขึ้นไป'),
            ('ค่าออกนอกสถานที่ (ค้างคืน >= 12 ชม.)', 'offsite_overnight', 12, 1200, TRUE, 'ปฏิบัติงานนอกสถานที่และค้างคืน (รวมค่าที่พัก/เบี้ยเลี้ยง)'),
            ('ค่าเบี้ยเลี้ยงปฏิบัติงานพิเศษ (>= 4 ชม.)', 'allowance', 4, 250, FALSE, 'เบี้ยเลี้ยงปฏิบัติงานนอกเวลาหรือภาคสนาม');
        `);
      }

      const { rows: tplCount } = await client.query(`SELECT COUNT(*)::int AS cnt FROM evaluation_templates`);
      if (tplCount[0].cnt === 0) {
        await client.query(`
          INSERT INTO evaluation_templates (name, target_type, passing_score, criteria) VALUES
            ('แบบประเมินทดลองงานมาตรฐาน 119 วัน', 'probation', 70, '[
              {"key":"work_quality","label":"คุณภาพและความถูกต้องของงาน","weight":30,"max_score":100},
              {"key":"responsibility","label":"ความรับผิดชอบและการส่งมอบตรงเวลา","weight":25,"max_score":100},
              {"key":"attendance","label":"การมาทำงาน ตรงต่อเวลา และวินัย","weight":25,"max_score":100},
              {"key":"teamwork","label":"การสื่อสารและการทำงานร่วมกับทีม","weight":20,"max_score":100}
            ]'::jsonb),
            ('แบบประเมินทดลองงานสาย Tech / Product', 'probation', 75, '[
              {"key":"tech_skill","label":"ทักษะทางเทคนิคและการแก้ปัญหา","weight":35,"max_score":100},
              {"key":"delivery","label":"ความเร็วและคุณภาพในการส่งมอบงาน","weight":30,"max_score":100},
              {"key":"culture","label":"การปรับตัวและวัฒนธรรมองค์กร","weight":20,"max_score":100},
              {"key":"attendance","label":"การลงเวลาและการเข้าร่วมประชุม","weight":15,"max_score":100}
            ]'::jsonb);
        `);

        // Set EMP-104 (kanyarat) as in_probation with due evaluation for testing, and assign manager_id
        await client.query(`
          UPDATE employees SET manager_id = 6 WHERE emp_code IN ('EMP-101', 'EMP-102') AND manager_id IS NULL;
          UPDATE employees SET manager_id = 1 WHERE emp_code IN ('EMP-103', 'EMP-104') AND manager_id IS NULL;
          UPDATE employees
          SET employment_status = 'probation',
              probation_status = 'in_probation',
              probation_days = 119,
              probation_end_date = CURRENT_DATE + INTERVAL '7 days'
          WHERE emp_code = 'EMP-104' AND probation_end_date IS NULL;
        `);
      }

      // Performance indexes for faster bootstrap and polling queries
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_att_logs_emp_workdate ON attendance_logs(employee_id, work_date DESC);
        CREATE INDEX IF NOT EXISTS idx_att_logs_timestamp ON attendance_logs(timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_leave_req_emp_created ON leave_requests(employee_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_leave_req_status_created ON leave_requests(status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_notifications_emp_created ON notifications(employee_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_overtime_req_emp_created ON overtime_requests(employee_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_overtime_req_date_status ON overtime_requests(ot_date, status, employee_id);
        CREATE INDEX IF NOT EXISTS idx_payroll_rec_emp_period ON payroll_records(employee_id, period_month DESC);
        CREATE INDEX IF NOT EXISTS idx_shift_rosters_emp_date ON shift_rosters(employee_id, roster_date);
      `);
    });
    globalThis.__hrSchemaInitialized = true;
  })();

  try {
    await globalThis.__hrSchemaInitPromise;
  } catch (err) {
    globalThis.__hrSchemaInitPromise = undefined;
    throw err;
  }
}
