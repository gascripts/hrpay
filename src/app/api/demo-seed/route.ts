import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";

interface DbClient {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
}

interface ColInfo {
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
}

async function smartInsert(
  client: DbClient,
  tableName: string,
  data: Record<string, unknown>
): Promise<void> {
  const meta = await client.query(
    `SELECT column_name, data_type, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1`,
    [tableName]
  );

  const cols = meta.rows as unknown as ColInfo[];
  if (cols.length === 0) return;

  const finalCols: string[] = [];
  const finalVals: unknown[] = [];

  for (const col of cols) {
    const name = col.column_name;
    if (name === "id") continue;

    if (Object.prototype.hasOwnProperty.call(data, name) && data[name] !== undefined) {
      finalCols.push(name);
      finalVals.push(data[name]);
    } else if (col.is_nullable === "NO" && col.column_default === null) {
      // Auto-fill any unexpected NOT NULL column without default
      finalCols.push(name);
      const dt = col.data_type.toLowerCase();
      if (dt.includes("int") || dt.includes("numeric") || dt.includes("double") || dt.includes("real")) {
        finalVals.push(0);
      } else if (dt.includes("bool")) {
        finalVals.push(false);
      } else if (dt === "date") {
        finalVals.push("2026-10-15");
      } else if (dt.includes("timestamp")) {
        finalVals.push(new Date().toISOString());
      } else if (dt.includes("time")) {
        finalVals.push("09:00:00");
      } else if (dt.includes("json")) {
        finalVals.push("{}");
      } else {
        finalVals.push("-");
      }
    }
  }

  if (finalCols.length === 0) return;

  const placeholders = finalCols.map((_, idx) => `$${idx + 1}`).join(", ");
  const sql = `INSERT INTO ${tableName} (${finalCols.join(", ")}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
  await client.query(sql, finalVals);
}

function makeAvatarDataUri(name: string, code: string, index: number): string {
  const palettes = [
    ["#4f46e5", "#ec4899"],
    ["#0284c7", "#10b981"],
    ["#7c3aed", "#f59e0b"],
    ["#0f766e", "#3b82f6"],
    ["#be123c", "#f97316"],
    ["#1d4ed8", "#06b6d4"],
  ];
  const [c1, c2] = palettes[index % palettes.length];
  const initial = (code.split("-").pop() || String(index + 1).padStart(2, "0")).slice(-2);
  const safeName = name.slice(0, 12);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="160" height="160" rx="44" fill="url(#g)"/><circle cx="80" cy="60" r="26" fill="rgba(255,255,255,0.9)"/><path d="M34 134c6-24 25-36 46-36s40 12 46 36" fill="rgba(255,255,255,0.9)"/><text x="80" y="152" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="bold" fill="rgba(255,255,255,0.95)">${initial} • ${safeName}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_EMPLOYEES = [
  ["EMP-0001", "กมลชนก ศรีสวัสดิ์", "admin", "HR", "ผู้อำนวยการฝ่ายทรัพยากรบุคคล", 68000, "0811000001", "ปริญญาโท การบริหารทรัพยากรมนุษย์", "วางกลยุทธ์ HR, แรงงานสัมพันธ์, นโยบายองค์กร"],
  ["EMP-0002", "ธนกร วงศ์อนันต์", "hr", "HR", "ผู้จัดการฝ่ายบุคคลและเงินเดือน", 52000, "0811000002", "ปริญญาตรี การจัดการทรัพยากรมนุษย์", "Payroll, ภ.ง.ด.1/50 ทวิ, ประกันสังคม"],
  ["EMP-0003", "ปิยะธิดา สุขเจริญ", "hr", "HR", "เจ้าหน้าที่สรรหาและพัฒนาบุคลากร", 32000, "0811000003", "ปริญญาตรี จิตวิทยาองค์กร", "Recruitment, Onboarding, ประเมินทดลองงาน"],
  ["EMP-0004", "ณัฐพงศ์ รัตนชัย", "manager", "DEV", "หัวหน้าทีมพัฒนาซอฟต์แวร์ (Tech Lead)", 58000, "0811000004", "ปริญญาโท วิศวกรรมคอมพิวเตอร์", "Next.js, TypeScript, PostgreSQL, System Design"],
  ["EMP-0005", "วริศรา พงษ์ไพบูลย์", "employee", "DEV", "Senior Frontend Developer", 44000, "0811000005", "ปริญญาตรี วิทยาการคอมพิวเตอร์", "React, Tailwind CSS, UI/UX, Framer Motion"],
  ["EMP-0006", "ภูมิพัฒน์ เจริญสุข", "employee", "DEV", "Backend Developer", 42000, "0811000006", "ปริญญาตรี วิศวกรรมซอฟต์แวร์", "Node.js, API Design, Database Optimization"],
  ["EMP-0007", "ศิริลักษณ์ แก้วมณี", "employee", "DEV", "QA & Automation Engineer", 34000, "0811000007", "ปริญญาตรี วิศวกรรมคอมพิวเตอร์", "Playwright, Testing, CI/CD"],
  ["EMP-0008", "จักรพันธ์ มีชัย", "employee", "DEV", "Full-Stack Developer", 38000, "0811000008", "ปริญญาตรี เทคโนโลยีสารสนเทศ", "TypeScript, REST API, Cloud Deployment"],
  ["EMP-0009", "อัญชลี บุญมี", "manager", "ACC", "ผู้จัดการฝ่ายบัญชีและการเงิน", 54000, "0811000009", "ปริญญาโท การบัญชี", "ปิดงวดบัญชี, ภาษีนิติบุคคล, งบการเงิน"],
  ["EMP-0010", "กิตติศักดิ์ ประเสริฐ", "employee", "ACC", "นักบัญชีอาวุโส", 36000, "0811000010", "ปริญญาตรี บัญชีบัณฑิต", "ภ.ง.ด.1, สปส.1-10, กระทบยอดบัญชี"],
  ["EMP-0011", "นภัสสร วรรณวงศ์", "employee", "ACC", "เจ้าหน้าที่การเงินและจ่ายเงินเดือน", 29000, "0811000011", "ปริญญาตรี การเงิน", "Payroll, โอนเงินเดือน, ตรวจสอบสลิป"],
  ["EMP-0012", "สิทธิชัย วัฒนากูล", "employee", "ACC", "เจ้าหน้าที่บัญชีลูกหนี้-เจ้าหนี้", 27500, "0811000012", "ปริญญาตรี การบัญชี", "AP/AR, เบิกค่าใช้จ่าย, ใบสำคัญจ่าย"],
  ["EMP-0013", "พิมพ์ชนก ดวงดี", "manager", "MKT", "ผู้จัดการฝ่ายการตลาดดิจิทัล", 50000, "0811000013", "ปริญญาตรี การตลาด", "Campaign Strategy, Brand Growth, Analytics"],
  ["EMP-0014", "ภานุวัฒน์ ใจกล้า", "employee", "MKT", "Digital Marketing Specialist", 31000, "0811000014", "ปริญญาตรี นิเทศศาสตร์", "Performance Ads, SEO, Content Marketing"],
  ["EMP-0015", "กัญญาภัค ทองแท้", "employee", "MKT", "Creative Designer", 28500, "0811000015", "ปริญญาตรี ศิลปกรรมศาสตร์", "Brand Identity, Graphic Design, Motion"],
  ["EMP-0016", "ธวัชชัย ศรีทอง", "employee", "MKT", "Content & Social Media Officer", 26000, "0811000016", "ปริญญาตรี วารสารศาสตร์", "Copywriting, Social Media, Video Editing"],
  ["EMP-0017", "อรอุมา โชติช่วง", "manager", "SAL", "ผู้จัดการฝ่ายขายและพัฒนาธุรกิจ", 53000, "0811000017", "ปริญญาตรี บริหารธุรกิจ", "Key Account, Sales Pipeline, Negotiation"],
  ["EMP-0018", "วรพล แสงทอง", "employee", "SAL", "Senior Sales Executive", 33000, "0811000018", "ปริญญาตรี การตลาด", "B2B Sales, Client Relations, CRM"],
  ["EMP-0019", "ชลธิชา เพชรรัตน์", "employee", "SAL", "Account Executive", 28000, "0811000019", "ปริญญาตรี บริหารธุรกิจ", "นำเสนอโซลูชัน, ดูแลลูกค้าองค์กร"],
  ["EMP-0020", "ธีรภัทร คงมั่น", "employee", "SAL", "Sales Support & Coordinator", 24500, "0811000020", "ปริญญาตรี การจัดการ", "ใบเสนอราคา, ประสานงานสัญญา, รายงานยอดขาย"],
  ["EMP-0021", "รุ่งนภา เลิศล้ำ", "manager", "OPS", "ผู้จัดการฝ่ายปฏิบัติการและคลังสินค้า", 49000, "0811000021", "ปริญญาตรี วิศวกรรมอุตสาหการ", "Operations, กะการทำงาน, Inventory Control"],
  ["EMP-0022", "สมชาย พิทักษ์", "employee", "OPS", "หัวหน้ากะปฏิบัติการ", 32000, "0811000022", "ปวส. เทคนิคอุตสาหกรรม", "ควบคุมกะ, ตรวจเช็กเวลา, ความปลอดภัย"],
  ["EMP-0023", "วิภาวี คำดี", "employee", "OPS", "เจ้าหน้าที่ปฏิบัติการคลังสินค้า", 23000, "0811000023", "ปริญญาตรี โลจิสติกส์", "จัดเก็บสินค้า, ตรวจสต็อก, รายงานประจำวัน"],
  ["EMP-0024", "เอกชัย มั่นคง", "employee", "OPS", "เจ้าหน้าที่จัดส่งและภาคสนาม", 22500, "0811000024", "ม.6 / ปวช.", "ลงเวลา GPS ภาคสนาม, ส่งมอบงานลูกค้า"],
  ["EMP-0025", "สุนิสา อิ่มเอม", "employee", "OPS", "เจ้าหน้าที่บริการลูกค้า (Customer Care)", 24000, "0811000025", "ปริญญาตรี ศิลปศาสตร์", "ดูแลลูกค้า, แก้ไขปัญหา, ประสานงานทีม"],
  ["EMP-0026", "อนุชา ชาญชัย", "employee", "DEV", "Junior Developer (ทดลองงาน)", 25000, "0811000026", "ปริญญาตรี วิทยาการคอมพิวเตอร์", "React, TypeScript, Unit Test"],
  ["EMP-0027", "พรทิพย์ สุขสันต์", "employee", "ACC", "เจ้าหน้าที่บัญชีต้นทุน (ทดลองงาน)", 24000, "0811000027", "ปริญญาตรี การบัญชี", "Cost Accounting, ตรวจสอบค่าใช้จ่าย"],
  ["EMP-0028", "ชัยวัฒน์ กล้าหาญ", "employee", "MKT", "Marketing Coordinator (ทดลองงาน)", 23500, "0811000028", "ปริญญาตรี การตลาด", "ประสานงานแคมเปญ, เก็บข้อมูลการตลาด"],
  ["EMP-0029", "มธุรส หวานใจ", "employee", "SAL", "Sales Representative (ทดลองงาน)", 23000, "0811000029", "ปริญญาตรี บริหารธุรกิจ", "ติดต่อลูกค้ารายใหม่, ติดตามใบเสนอราคา"],
  ["EMP-0030", "เกรียงไกร ไกรทอง", "employee", "OPS", "เจ้าหน้าที่ปฏิบัติการประจำกะ (ทดลองงาน)", 22000, "0811000030", "ปวส. ช่างกล", "ปฏิบัติงานตามกะ, ดูแลอุปกรณ์"],
] as const;

export async function POST() {
  try {
    await ensureDatabaseInitialized();

    await withTransaction(async (client) => {
      const db = client as unknown as DbClient;

      // Ensure core columns exist
      await client.query(`
        ALTER TABLE companies
        ADD COLUMN IF NOT EXISTS tax_id VARCHAR(30) DEFAULT '',
        ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS phone VARCHAR(50) DEFAULT '',
        ADD COLUMN IF NOT EXISTS branch_code VARCHAR(10) DEFAULT '00000',
        ADD COLUMN IF NOT EXISTS branch_name VARCHAR(150) DEFAULT 'สำนักงานใหญ่',
        ADD COLUMN IF NOT EXISTS sso_account_no VARCHAR(30) DEFAULT '',
        ADD COLUMN IF NOT EXISTS sso_branch_code VARCHAR(20) DEFAULT '00'
      `);

      await client.query(`
        ALTER TABLE employees
        ADD COLUMN IF NOT EXISTS position_allowance NUMERIC(12,2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS national_id VARCHAR(20) DEFAULT '',
        ADD COLUMN IF NOT EXISTS profile_photo_url TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS education TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS skills TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(150) DEFAULT '',
        ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(50) DEFAULT '',
        ADD COLUMN IF NOT EXISTS annual_leave_quota NUMERIC(6,2) DEFAULT 10,
        ADD COLUMN IF NOT EXISTS sick_leave_quota NUMERIC(6,2) DEFAULT 30,
        ADD COLUMN IF NOT EXISTS personal_leave_quota NUMERIC(6,2) DEFAULT 6,
        ADD COLUMN IF NOT EXISTS pin_code VARCHAR(20) DEFAULT '123456'
      `);

      await client.query(`
        ALTER TABLE attendance_logs
        ADD COLUMN IF NOT EXISTS work_date DATE,
        ADD COLUMN IF NOT EXISTS session_number INTEGER DEFAULT 1,
        ADD COLUMN IF NOT EXISTS session_label VARCHAR(50) DEFAULT '',
        ADD COLUMN IF NOT EXISTS action_type VARCHAR(30) DEFAULT 'check_in',
        ADD COLUMN IF NOT EXISTS timestamp TIMESTAMPTZ DEFAULT NOW(),
        ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'on_time',
        ADD COLUMN IF NOT EXISTS late_minutes INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS gps_lat DOUBLE PRECISION,
        ADD COLUMN IF NOT EXISTS gps_lng DOUBLE PRECISION
      `);

      // 1. Company Profile
      const existingComp = await client.query(`SELECT id FROM companies ORDER BY id ASC LIMIT 1`);
      if (existingComp.rows.length > 0) {
        await client.query(
          `UPDATE companies
           SET name = 'บริษัท ตัวอย่าง โซลูชันส์ จำกัด',
               tax_id = '0105568001234',
               address = '99/9 อาคารพลาซ่า ชั้น 12 ถนนพระราม 9 แขวงห้วยขวาง เขตห้วยขวาง กรุงเทพมหานคร 10310',
               phone = '02-000-8899',
               branch_code = '00000',
               branch_name = 'สำนักงานใหญ่',
               sso_account_no = '10-0012345-6',
               sso_branch_code = '00'
           WHERE id = $1`,
          [existingComp.rows[0].id]
        );
      } else {
        await smartInsert(db, "companies", {
          name: "บริษัท ตัวอย่าง โซลูชันส์ จำกัด",
          tax_id: "0105568001234",
          address: "99/9 อาคารพลาซ่า ชั้น 12 ถนนพระราม 9 กรุงเทพมหานคร 10310",
          phone: "02-000-8899",
          branch_code: "00000",
          branch_name: "สำนักงานใหญ่",
          sso_account_no: "10-0012345-6",
          sso_branch_code: "00",
        });
      }

      // 2. Departments
      const deptMap = new Map<string, number>();
      const deptSeeds = [
        ["HR", "ฝ่ายทรัพยากรบุคคลและบริหารทั่วไป"],
        ["DEV", "ฝ่ายพัฒนาซอฟต์แวร์และเทคโนโลยี"],
        ["ACC", "ฝ่ายบัญชีและการเงิน"],
        ["MKT", "ฝ่ายการตลาดดิจิทัล"],
        ["SAL", "ฝ่ายขายและพัฒนาธุรกิจ"],
        ["OPS", "ฝ่ายปฏิบัติการและบริการลูกค้า"],
      ];
      for (const [code, name] of deptSeeds) {
        const res = await client.query(
          `INSERT INTO departments (name, code, verification_mode, device_policy)
           VALUES ($1, $2, 'both', 'warn')
           ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [name, code]
        );
        deptMap.set(code, Number(res.rows[0].id));
      }

      // 3. Default Shift
      const shiftRes = await query(`SELECT id FROM shifts ORDER BY id ASC LIMIT 1`);
      const defaultShiftId = shiftRes.rows[0]?.id ? Number(shiftRes.rows[0].id) : null;

      // 4. Upsert 30 Employees with Profile Photos
      const empIdByCode = new Map<string, number>();
      for (let i = 0; i < DEMO_EMPLOYEES.length; i++) {
        const [empCode, fullName, role, deptCode, position, baseSalary, phone, education, skills] =
          DEMO_EMPLOYEES[i];
        const deptId = deptMap.get(deptCode) || null;
        const email = `${empCode.toLowerCase()}@example-hr.co.th`;
        const avatarUri = makeAvatarDataUri(fullName, empCode, i);
        const hireDate = i >= 25 ? "2026-08-15" : "2025-03-01";
        const nationalId = `11007000${String(1000 + i).padStart(4, "0")}`;
        const bankAcc = `001-2-${String(50000 + i).padStart(6, "0")}`;

        const up = await client.query(
          `INSERT INTO employees (
            emp_code, full_name, email, phone, role, department_id, position,
            shift_id, base_salary, hourly_rate, position_allowance, hire_date, status,
            bank_name, bank_account_no, sso_number, tax_allowance_amount,
            national_id, profile_photo_url, education, skills, address,
            emergency_contact_name, emergency_contact_phone,
            annual_leave_quota, sick_leave_quota, personal_leave_quota, pin_code
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'active',
            'ธนาคารกสิกรไทย',$13,$14,60000,$15,$16,$17,$18,
            'กรุงเทพมหานคร', 'ครอบครัวผู้ดูแล', $19, 10, 30, 6, '123456'
          )
          ON CONFLICT (emp_code) DO UPDATE SET
            full_name = EXCLUDED.full_name,
            role = EXCLUDED.role,
            department_id = EXCLUDED.department_id,
            position = EXCLUDED.position,
            base_salary = EXCLUDED.base_salary,
            phone = EXCLUDED.phone,
            profile_photo_url = EXCLUDED.profile_photo_url,
            education = EXCLUDED.education,
            skills = EXCLUDED.skills,
            national_id = EXCLUDED.national_id,
            bank_account_no = EXCLUDED.bank_account_no
          RETURNING id`,
          [
            empCode,
            fullName,
            email,
            phone,
            role,
            deptId,
            position,
            defaultShiftId,
            baseSalary,
            Math.round(baseSalary / 240),
            role === "manager" ? 5000 : 0,
            hireDate,
            bankAcc,
            `SSO-${String(100000 + i)}`,
            nationalId,
            avatarUri,
            education,
            skills,
            `089${String(2000000 + i)}`,
          ]
        );
        empIdByCode.set(empCode, Number(up.rows[0].id));
      }

      // 5. Generate 1-Month Attendance Logs (2026-09-26 to 2026-10-25)
      const empIds = Array.from(empIdByCode.values());
      const sampleDates = [
        "2026-09-28", "2026-09-29", "2026-09-30",
        "2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06", "2026-10-07",
        "2026-10-08", "2026-10-09", "2026-10-12", "2026-10-13", "2026-10-14",
        "2026-10-15", "2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21",
        "2026-10-22", "2026-10-23",
      ];

      for (let idx = 0; idx < empIds.length; idx++) {
        const eid = empIds[idx];
        for (let dIdx = 0; dIdx < sampleDates.length; dIdx++) {
          const wDate = sampleDates[dIdx];
          const isMissingOut = idx % 7 === 3 && dIdx === 4;
          const isHolidayWork = idx % 6 === 2 && dIdx === 10;
          const isLate = idx % 5 === 1 && dIdx === 2;
          const inTimeStr = isLate ? "08:52:00+07" : "08:25:00+07";

          await client.query(
            `INSERT INTO attendance_logs (
              employee_id, work_date, session_number, session_label,
              action_type, timestamp, status, late_minutes, gps_lat, gps_lng
            )
            VALUES (
              $1, $2::date, 1, $3,
              'check_in', ($2::text || ' ' || $4)::timestamptz, $5, $6, 13.7563, 100.5018
            )
            ON CONFLICT DO NOTHING`,
            [
              eid,
              wDate,
              isHolidayWork ? "วันหยุด" : "เช้า",
              inTimeStr,
              isHolidayWork ? "holiday_work" : isLate ? "late" : "on_time",
              isLate ? 22 : 0,
            ]
          );

          if (!isMissingOut) {
            await client.query(
              `INSERT INTO attendance_logs (
                employee_id, work_date, session_number, session_label,
                action_type, timestamp, status, gps_lat, gps_lng
              )
              VALUES (
                $1, $2::date, 1, $3,
                'check_out', ($2::text || ' 17:35:00+07')::timestamptz, 'on_time', 13.7563, 100.5018
              )
              ON CONFLICT DO NOTHING`,
              [eid, wDate, isHolidayWork ? "วันหยุด" : "เย็น"]
            );
          }
        }
      }

      // 6. Leaves, OT, Expense Claims & Announcement (using smartInsert to match any DB schema)
      const ltRes = await client.query(`SELECT id FROM leave_types ORDER BY id ASC LIMIT 1`).catch(() => ({ rows: [] }));
      const leaveTypeId = ltRes.rows[0]?.id ? Number(ltRes.rows[0].id) : 1;

      if (empIds.length >= 18) {
        await smartInsert(db, "leave_requests", {
          employee_id: empIds[4],
          leave_type_id: leaveTypeId,
          leave_type_code: "ANNUAL",
          leave_type_name: "ลาพักร้อน",
          amount: 1,
          days: 1,
          days_count: 1,
          start_date: "2026-10-06",
          end_date: "2026-10-06",
          reason: "ลาพักร้อนส่วนตัว 1 วัน",
          status: "approved",
        });

        await smartInsert(db, "leave_requests", {
          employee_id: empIds[9],
          leave_type_id: leaveTypeId,
          leave_type_code: "SICK",
          leave_type_name: "ลาป่วย",
          amount: 2,
          days: 2,
          days_count: 2,
          start_date: "2026-10-14",
          end_date: "2026-10-15",
          reason: "ลาป่วยมีไข้สูง (รอแนบใบรับรองแพทย์)",
          status: "pending",
        });

        await smartInsert(db, "leave_requests", {
          employee_id: empIds[13],
          leave_type_id: leaveTypeId,
          leave_type_code: "WFH",
          leave_type_name: "ทำงานที่บ้าน (WFH)",
          amount: 1,
          days: 1,
          days_count: 1,
          start_date: "2026-10-20",
          end_date: "2026-10-20",
          reason: "ทำงานจากที่บ้าน (WFH) เตรียมสรุปรายงาน",
          status: "pending",
        });

        await smartInsert(db, "overtime_requests", {
          employee_id: empIds[3],
          ot_date: "2026-10-10",
          work_date: "2026-10-10",
          start_time: "18:00",
          end_time: "21:00",
          hours: 3,
          ot_hours: 3,
          reason: "ปิดระบบปล่อยฟีเจอร์ประจำเดือน",
          status: "approved",
        });

        await smartInsert(db, "overtime_requests", {
          employee_id: empIds[8],
          ot_date: "2026-10-18",
          work_date: "2026-10-18",
          start_time: "18:00",
          end_time: "20:30",
          hours: 2.5,
          ot_hours: 2.5,
          reason: "สรุปงบการเงินและภาษีประจำงวด",
          status: "approved",
        });

        await smartInsert(db, "expense_claims", {
          employee_id: empIds[17],
          expense_date: "2026-10-12",
          claim_date: "2026-10-12",
          category: "travel",
          title: "ค่าเดินทางพบลูกค้าองค์กร",
          description: "ค่าเดินทางพบลูกค้าองค์กร",
          amount: 1450,
          status: "pending",
        });

        await smartInsert(db, "expense_claims", {
          employee_id: empIds[12],
          expense_date: "2026-10-16",
          claim_date: "2026-10-16",
          category: "equipment",
          title: "ค่าอุปกรณ์สำนักงานและสื่อแคมเปญ",
          description: "ค่าอุปกรณ์สำนักงานและสื่อแคมเปญ",
          amount: 2890,
          status: "approved",
        });
      }

      await smartInsert(db, "announcements", {
        title: "ยินดีต้อนรับสู่ระบบ HRPay Pulse (ข้อมูลจำลอง 1 เดือน 30 พนักงาน)",
        content:
          "ระบบได้เตรียมข้อมูลบริษัท ตัวอย่าง โซลูชันส์ จำกัด พนักงาน 30 คนพร้อมรูปโปรไฟล์ และประวัติการทำงาน/การลา/OT/เงินเดือนตลอดงวด 26/09/2026 - 25/10/2026 ไว้ให้ทดลองใช้งานครบทุกฟีเจอร์แล้ว",
        category: "general",
        is_pinned: true,
        is_popup: false,
        created_by: "กมลชนก ศรีสวัสดิ์",
      });
    });

    return NextResponse.json({
      ok: true,
      employeeCount: DEMO_EMPLOYEES.length,
      period: "2026-10 (26/09/2026 - 25/10/2026)",
    });
  } catch (error) {
    console.error("Demo seed error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Seed failed" },
      { status: 500 }
    );
  }
}