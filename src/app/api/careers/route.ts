import { NextRequest, NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";

async function ensureCareersTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS career_jobs (
      id SERIAL PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      department_name VARCHAR(150) DEFAULT '',
      location_name VARCHAR(200) DEFAULT '',
      employment_type VARCHAR(100) DEFAULT 'ประจำ (Full-Time)',
      salary_range VARCHAR(120) DEFAULT '',
      headcount INTEGER DEFAULT 1,
      description TEXT DEFAULT '',
      requirements TEXT DEFAULT '',
      is_open BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS career_applications (
      id SERIAL PRIMARY KEY,
      tracking_code VARCHAR(60) UNIQUE NOT NULL,
      job_id INTEGER NOT NULL REFERENCES career_jobs(id) ON DELETE CASCADE,
      full_name VARCHAR(200) NOT NULL,
      email VARCHAR(200) NOT NULL,
      phone VARCHAR(60) NOT NULL,
      portfolio_url TEXT DEFAULT '',
      cover_note TEXT DEFAULT '',
      resume_file_name VARCHAR(255) DEFAULT '',
      resume_file_url TEXT DEFAULT '',
      status VARCHAR(40) DEFAULT 'applied', -- 'applied' | 'reviewing' | 'interview' | 'hired' | 'rejected'
      interview_at TIMESTAMPTZ,
      interview_location VARCHAR(255) DEFAULT '',
      interview_note TEXT DEFAULT '',
      hired_employee_id INTEGER,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureCareersTables();

    const trackingCode = (req.nextUrl.searchParams.get("trackingCode") || "").trim();
    const phone = (req.nextUrl.searchParams.get("phone") || "").trim();

    if (trackingCode || phone) {
      const lookupRes = await query(
        `SELECT ca.id, ca.tracking_code, ca.job_id, ca.full_name, ca.email, ca.phone,
                ca.portfolio_url, ca.resume_file_name, ca.status, ca.interview_at,
                ca.interview_location, ca.interview_note, ca.hired_employee_id, ca.created_at,
                cj.title AS job_title, COALESCE(d.name, cj.department_name, '') AS department_name
         FROM career_applications ca
         JOIN career_jobs cj ON ca.job_id = cj.id
         LEFT JOIN departments d ON cj.department_id = d.id
         WHERE ($1 = '' OR UPPER(ca.tracking_code) = UPPER($1))
           AND ($2 = '' OR ca.phone = $2)
         ORDER BY ca.created_at DESC LIMIT 20`,
        [trackingCode, phone]
      );

      return NextResponse.json({
        ok: true,
        applications: lookupRes.rows,
      });
    }

    const jobsRes = await query(
      `SELECT cj.*,
              COALESCE(d.name, cj.department_name, 'ทั่วไป') AS department_name,
              COALESCE(d.code, 'GEN') AS department_code,
              (SELECT COUNT(*)::int FROM career_applications ca WHERE ca.job_id = cj.id) AS applicant_count
       FROM career_jobs cj
       LEFT JOIN departments d ON cj.department_id = d.id
       ORDER BY cj.is_open DESC, cj.id DESC`
    );

    const appsRes = await query(
      `SELECT ca.*,
              cj.title AS job_title,
              COALESCE(d.name, cj.department_name, 'ทั่วไป') AS department_name,
              COALESCE(d.code, 'GEN') AS department_code
       FROM career_applications ca
       JOIN career_jobs cj ON ca.job_id = cj.id
       LEFT JOIN departments d ON cj.department_id = d.id
       ORDER BY ca.created_at DESC LIMIT 200`
    );

    return NextResponse.json({
      ok: true,
      jobs: jobsRes.rows,
      applications: appsRes.rows,
    });
  } catch (error) {
    console.error("Careers GET error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load careers" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureCareersTables();
    const body = await req.json();
    const { action } = body;

    // 1. Create or Update Job Posting
    if (action === "upsert_job") {
      const {
        id,
        title,
        departmentId = null,
        departmentName = "",
        locationName = "",
        employmentType = "ประจำ (Full-Time)",
        salaryRange = "",
        headcount = 1,
        description = "",
        requirements = "",
        isOpen = true,
      } = body;

      if (!String(title || "").trim()) {
        return NextResponse.json({ ok: false, error: "กรุณาระบุชื่อตำแหน่งงาน" }, { status: 400 });
      }

      if (id) {
        const res = await query(
          `UPDATE career_jobs
           SET title = $1, department_id = $2, department_name = $3, location_name = $4,
               employment_type = $5, salary_range = $6, headcount = $7, description = $8,
               requirements = $9, is_open = $10
           WHERE id = $11 RETURNING *`,
          [
            String(title).trim(),
            departmentId ? Number(departmentId) : null,
            departmentName,
            locationName,
            employmentType,
            salaryRange,
            Number(headcount || 1),
            description,
            requirements,
            Boolean(isOpen),
            Number(id),
          ]
        );
        return NextResponse.json({ ok: true, job: res.rows[0] });
      }

      const res = await query(
        `INSERT INTO career_jobs (
          title, department_id, department_name, location_name, employment_type,
          salary_range, headcount, description, requirements, is_open
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [
          String(title).trim(),
          departmentId ? Number(departmentId) : null,
          departmentName,
          locationName,
          employmentType,
          salaryRange,
          Number(headcount || 1),
          description,
          requirements,
          Boolean(isOpen),
        ]
      );
      return NextResponse.json({ ok: true, job: res.rows[0] });
    }

    // 2. Toggle Open / Closed Status on a Job Posting
    if (action === "toggle_job_status") {
      const { id, isOpen } = body;
      const res = await query(
        `UPDATE career_jobs SET is_open = $1 WHERE id = $2 RETURNING *`,
        [Boolean(isOpen), Number(id)]
      );
      return NextResponse.json({ ok: true, job: res.rows[0] });
    }

    // 3. Submit Job Application + Notify HR + Save to Database
    if (action === "submit_application") {
      const {
        jobId,
        fullName,
        email,
        phone,
        portfolioUrl = "",
        coverNote = "",
        resumeFileName = "",
        resumeFileUrl = "",
      } = body;

      if (!jobId || !String(fullName || "").trim() || !String(email || "").trim() || !String(phone || "").trim()) {
        return NextResponse.json(
          { ok: false, error: "กรุณากรอกตำแหน่ง ชื่อ-นามสกุล อีเมล และเบอร์โทรศัพท์ให้ครบถ้วน" },
          { status: 400 }
        );
      }

      const jobRes = await query(`SELECT * FROM career_jobs WHERE id = $1`, [Number(jobId)]);
      if (jobRes.rows.length === 0) {
        return NextResponse.json({ ok: false, error: "ไม่พบตำแหน่งงานที่เลือก" }, { status: 404 });
      }
      const job = jobRes.rows[0];
      if (!job.is_open) {
        return NextResponse.json({ ok: false, error: "ตำแหน่งงานนี้ปิดรับสมัครแล้ว" }, { status: 400 });
      }

      const trackingCode = `JOB-${new Date().getFullYear().toString().slice(-2)}${String(
        new Date().getMonth() + 1
      ).padStart(2, "0")}-${Math.floor(10000 + Math.random() * 90000)}`;

      const ins = await query(
        `INSERT INTO career_applications (
          tracking_code, job_id, full_name, email, phone, portfolio_url,
          cover_note, resume_file_name, resume_file_url, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'applied') RETURNING *`,
        [
          trackingCode,
          Number(jobId),
          String(fullName).trim(),
          String(email).trim(),
          String(phone).trim(),
          portfolioUrl,
          coverNote,
          resumeFileName,
          resumeFileUrl,
        ]
      );

      // Notify HR / Admin about new applicant
      await query(
        `INSERT INTO notifications (employee_id, title, message, type)
         VALUES (1, $1, $2, 'info')`,
        [
          `ผู้สมัครงานใหม่: ${fullName} (${trackingCode})`,
          `สมัครตำแหน่ง "${job.title}" • โทร ${phone} • อีเมล ${email}`,
        ]
      );

      return NextResponse.json({ ok: true, application: ins.rows[0], trackingCode });
    }

    // 4. Update Application Status & Interview Schedule
    if (action === "update_application") {
      const { id, status, interviewAt = null, interviewLocation = "", interviewNote = "" } = body;
      const res = await query(
        `UPDATE career_applications
         SET status = COALESCE($1, status),
             interview_at = $2,
             interview_location = $3,
             interview_note = $4
         WHERE id = $5 RETURNING *`,
        [status, interviewAt || null, interviewLocation, interviewNote, Number(id)]
      );
      return NextResponse.json({ ok: true, application: res.rows[0] });
    }

    // 5. Hire Applicant -> Generate Employee Code by Department & Insert into Employees
    if (action === "hire_applicant") {
      const { applicationId, baseSalary = 25000, closeJobWhenFilled = false } = body;

      const hiredResult = await withTransaction(async (client) => {
        const appRes = await client.query(
          `SELECT ca.*, cj.title AS job_title, cj.department_id,
                  d.code AS dept_code, d.default_shift_id
           FROM career_applications ca
           JOIN career_jobs cj ON ca.job_id = cj.id
           LEFT JOIN departments d ON cj.department_id = d.id
           WHERE ca.id = $1 FOR UPDATE`,
          [Number(applicationId)]
        );
        if (appRes.rows.length === 0) {
          throw new Error("ไม่พบข้อมูลผู้สมัคร");
        }
        const applicant = appRes.rows[0];
        const deptPrefix = String(applicant.dept_code || "EMP")
          .replace(/[^A-Za-z0-9]/g, "")
          .toUpperCase() || "EMP";

        const cntRes = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM employees WHERE emp_code LIKE $1`,
          [`${deptPrefix}-%`]
        );
        const nextSeq = Number(cntRes.rows[0]?.cnt || 0) + 1;
        const generatedEmpCode = `${deptPrefix}-${String(nextSeq).padStart(4, "0")}`;

        const colors = ["#6366f1", "#ec4899", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6"];
        const avatarColor = colors[nextSeq % colors.length];

        const empIns = await client.query(
          `INSERT INTO employees (
            emp_code, full_name, email, phone, role, department_id,
            position, shift_id, base_salary, status, avatar_color,
            attachment_notes
          ) VALUES ($1,$2,$3,$4,'employee',$5,$6,$7,$8,'active',$9,$10)
          RETURNING *`,
          [
            generatedEmpCode,
            applicant.full_name,
            applicant.email,
            applicant.phone,
            applicant.department_id || null,
            applicant.job_title,
            applicant.default_shift_id || null,
            Number(baseSalary || 25000),
            avatarColor,
            `รับเข้าทำงานจากใบสมัคร ${applicant.tracking_code}${
              applicant.portfolio_url ? ` • Portfolio: ${applicant.portfolio_url}` : ""
            }`,
          ]
        );

        const newEmp = empIns.rows[0];

        await client.query(
          `UPDATE career_applications
           SET status = 'hired', hired_employee_id = $1
           WHERE id = $2`,
          [newEmp.id, applicant.id]
        );

        if (closeJobWhenFilled) {
          await client.query(`UPDATE career_jobs SET is_open = FALSE WHERE id = $1`, [applicant.job_id]);
        }

        return { employee: newEmp, generatedEmpCode };
      });

      return NextResponse.json({
        ok: true,
        employee: hiredResult.employee,
        generatedEmpCode: hiredResult.generatedEmpCode,
      });
    }

    return NextResponse.json({ ok: false, error: "Invalid careers action" }, { status: 400 });
  } catch (error) {
    console.error("Careers POST error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Careers operation failed" },
      { status: 500 }
    );
  }
}