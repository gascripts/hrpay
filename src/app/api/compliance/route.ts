import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { sendPushToEmployee, sendPushToRoles } from "@/lib/push";

let complianceTablesReady = false;
const lastComplianceEvalByEmp = new Map<number, number>();

async function ensureComplianceTables() {
  if (complianceTablesReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS warning_rules (
      id SERIAL PRIMARY KEY,
      name VARCHAR(200) NOT NULL,
      trigger_type VARCHAR(40) NOT NULL, -- 'late_count' | 'absent_count' | 'custom'
      threshold_count INTEGER DEFAULT 3,
      period_days INTEGER DEFAULT 30,
      template_title VARCHAR(250) NOT NULL,
      template_body TEXT NOT NULL,
      severity VARCHAR(30) DEFAULT 'warning',
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS warning_notices (
      id SERIAL PRIMARY KEY,
      doc_number VARCHAR(60) UNIQUE NOT NULL,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      rule_id INTEGER REFERENCES warning_rules(id) ON DELETE SET NULL,
      title VARCHAR(250) NOT NULL,
      body TEXT NOT NULL,
      trigger_summary TEXT DEFAULT '',
      status VARCHAR(30) DEFAULT 'pending_ack', -- 'pending_ack' | 'acknowledged'
      acknowledged_at TIMESTAMPTZ,
      ack_note TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS employee_petitions (
      id SERIAL PRIMARY KEY,
      ticket_number VARCHAR(60) UNIQUE NOT NULL,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      petition_type VARCHAR(40) NOT NULL, -- 'resignation' | 'complaint' | 'general'
      subject VARCHAR(250) NOT NULL,
      content TEXT NOT NULL,
      effective_date DATE,
      is_anonymous BOOLEAN DEFAULT FALSE,
      status VARCHAR(30) DEFAULT 'submitted', -- 'submitted' | 'reviewing' | 'resolved'
      hr_reply TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS leave_policies (
      id SERIAL PRIMARY KEY,
      leave_code VARCHAR(40) UNIQUE NOT NULL,
      leave_name VARCHAR(150) NOT NULL,
      min_advance_days INTEGER DEFAULT 0,
      require_med_cert_days INTEGER DEFAULT 0,
      allow_post_med_cert BOOLEAN DEFAULT TRUE,
      default_quota INTEGER DEFAULT 6,
      description TEXT DEFAULT ''
    )
  `);

  // Seed default warning rules if empty
  const ruleCount = await query(`SELECT COUNT(*)::int AS cnt FROM warning_rules`);
  if (ruleCount.rows[0].cnt === 0) {
    await query(
      `INSERT INTO warning_rules (name, trigger_type, threshold_count, period_days, template_title, template_body, severity)
       VALUES
       ('มาสายเกินกำหนดรายเดือน', 'late_count', 3, 30,
        'หนังสือแจ้งเตือนการมาปฏิบัติงานสายเกินกำหนด',
        'ตามระเบียบข้อบังคับเกี่ยวกับการทำงานของบริษัทฯ ตรวจพบว่าท่านมาปฏิบัติงานสายเกินจำนวนครั้งที่บริษัทกำหนดในรอบ 30 วัน จึงออกหนังสือฉบับนี้เพื่อตักเตือนและให้ปรับปรุงการตรงต่อเวลา',
        'warning'),
       ('ขาดงานโดยไม่แจ้งล่วงหน้าเกินกำหนด', 'absent_count', 2, 30,
        'หนังสือแจ้งเตือนการขาดงานโดยไม่มีเหตุอันควร',
        'บริษัทฯ ตรวจพบว่าท่านขาดงานเกินจำนวนวันที่กำหนดโดยไม่ได้ยื่นใบลาหรือได้รับอนุมัติล่วงหน้า ขอให้ท่านชี้แจงและปฏิบัติตามระเบียบบริษัทอย่างเคร่งครัด',
        'critical')`
    );
  }

  // Seed default leave & WFH policies if empty
  const polCount = await query(`SELECT COUNT(*)::int AS cnt FROM leave_policies`);
  if (polCount.rows[0].cnt === 0) {
    await query(
      `INSERT INTO leave_policies (leave_code, leave_name, min_advance_days, require_med_cert_days, allow_post_med_cert, default_quota, description)
       VALUES
       ('wfh', 'ทำงานที่บ้าน (Work From Home)', 1, 0, FALSE, 24, 'ยื่นขอ WFH ล่วงหน้าอย่างน้อย 1 วัน และเช็คอินผ่านระบบ WFH'),
       ('sick', 'ลาป่วย (Sick Leave)', 0, 3, TRUE, 30, 'ลาป่วยตั้งแต่ 3 วันขึ้นไป ต้องแนบใบรับรองแพทย์ (สามารถแนบเอกสารย้อนหลังได้)'),
       ('personal', 'ลากิจธุระอันจำเป็น (Personal Leave)', 3, 0, FALSE, 6, 'ต้องยื่นคำขอลากิจล่วงหน้าอย่างน้อย 3 วันทำการ'),
       ('annual', 'ลาพักร้อนประจำปี (Annual Leave)', 3, 0, FALSE, 10, 'ต้องยื่นคำขอลาพักร้อนล่วงหน้าอย่างน้อย 3 วัน'),
       ('maternity', 'ลาคลอดบุตร (Maternity Leave)', 15, 1, TRUE, 98, 'ลาคลอดได้ไม่เกิน 98 วัน แนบใบรับรองแพทย์/สูติบัตรได้ภายหลัง'),
       ('ordination', 'ลาอุปสมบท / ลาบวช (Ordination Leave)', 15, 0, FALSE, 15, 'ต้องยื่นขออนุญาตลาบวชล่วงหน้าอย่างน้อย 15 วัน')`
    );
  }

  // Ensure leave_requests has medical certificate columns
  await query(`ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS med_cert_url TEXT DEFAULT ''`);
  await query(`ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS med_cert_status VARCHAR(40) DEFAULT 'not_required'`);
  complianceTablesReady = true;
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureComplianceTables();

    const employeeId = req.nextUrl.searchParams.get("employeeId");

    // Auto-evaluate rules for this employee at most once every 2 minutes
    if (employeeId) {
      const empId = Number(employeeId);
      const lastAt = lastComplianceEvalByEmp.get(empId) || 0;
      if (Date.now() - lastAt > 120_000) {
        lastComplianceEvalByEmp.set(empId, Date.now());
        const [rulesRes, lateRes] = await Promise.all([
          query(`SELECT * FROM warning_rules WHERE is_active = TRUE`),
          query(
            `SELECT COUNT(*)::int AS cnt FROM attendance_logs
             WHERE employee_id = $1 AND status = 'late' AND work_date >= CURRENT_DATE - INTERVAL '30 days'`,
            [empId]
          ),
        ]);
        const lateCount = lateRes.rows[0]?.cnt || 0;

        for (const rule of rulesRes.rows) {
          if (rule.trigger_type === "late_count" && lateCount > Number(rule.threshold_count)) {
            const monthKey = new Date().toISOString().slice(0, 7);
            const docNum = `WARN-${monthKey.replace("-", "")}-${empId}-R${rule.id}`;
            await query(
              `INSERT INTO warning_notices (doc_number, employee_id, rule_id, title, body, trigger_summary, status)
               VALUES ($1, $2, $3, $4, $5, $6, 'pending_ack')
               ON CONFLICT (doc_number) DO NOTHING`,
              [
                docNum,
                empId,
                rule.id,
                rule.template_title,
                rule.template_body,
                `ตรวจพบมาสาย ${lateCount} ครั้ง (เกณฑ์ไม่เกิน ${rule.threshold_count} ครั้ง ใน ${rule.period_days} วัน)`,
              ]
            );
          }
        }
      }
    }

    const [rules, notices, petitions, policies] = await Promise.all([
      query(`SELECT * FROM warning_rules ORDER BY id ASC`),
      employeeId
        ? query(
            `SELECT wn.*, e.full_name, e.emp_code, d.name AS department_name
             FROM warning_notices wn
             JOIN employees e ON wn.employee_id = e.id
             LEFT JOIN departments d ON e.department_id = d.id
             WHERE wn.employee_id = $1
             ORDER BY wn.created_at DESC`,
            [Number(employeeId)]
          )
        : query(
            `SELECT wn.*, e.full_name, e.emp_code, d.name AS department_name
             FROM warning_notices wn
             JOIN employees e ON wn.employee_id = e.id
             LEFT JOIN departments d ON e.department_id = d.id
             ORDER BY wn.created_at DESC LIMIT 100`
          ),
      employeeId
        ? query(
            `SELECT ep.*, e.full_name, e.emp_code
             FROM employee_petitions ep
             JOIN employees e ON ep.employee_id = e.id
             WHERE ep.employee_id = $1
             ORDER BY ep.created_at DESC`,
            [Number(employeeId)]
          )
        : query(
            `SELECT ep.*, e.full_name, e.emp_code
             FROM employee_petitions ep
             JOIN employees e ON ep.employee_id = e.id
             ORDER BY ep.created_at DESC LIMIT 100`
          ),
      query(`SELECT * FROM leave_policies ORDER BY id ASC`),
    ]);

    return NextResponse.json({
      ok: true,
      warningRules: rules.rows,
      warningNotices: notices.rows,
      petitions: petitions.rows,
      leavePolicies: policies.rows,
    });
  } catch (error) {
    console.error("Compliance GET error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Compliance load failed" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureComplianceTables();
    const body = await req.json();
    const { action } = body;

    // 1. Add / Update Warning Rule & Template
    if (action === "upsert_warning_rule") {
      const {
        id,
        name,
        triggerType = "custom",
        thresholdCount = 3,
        periodDays = 30,
        templateTitle,
        templateBody,
        severity = "warning",
      } = body;

      if (id) {
        const res = await query(
          `UPDATE warning_rules
           SET name=$1, trigger_type=$2, threshold_count=$3, period_days=$4, template_title=$5, template_body=$6, severity=$7
           WHERE id=$8 RETURNING *`,
          [name, triggerType, Number(thresholdCount), Number(periodDays), templateTitle, templateBody, severity, Number(id)]
        );
        return NextResponse.json({ ok: true, rule: res.rows[0] });
      }

      const res = await query(
        `INSERT INTO warning_rules (name, trigger_type, threshold_count, period_days, template_title, template_body, severity)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [name, triggerType, Number(thresholdCount), Number(periodDays), templateTitle, templateBody, severity]
      );
      return NextResponse.json({ ok: true, rule: res.rows[0] });
    }

    // 2. Issue Warning Notice manually to specific employee(s)
    if (action === "issue_warning_notice") {
      const { employeeId, ruleId = null, title, body: noticeBody, triggerSummary = "ออกโดยฝ่ายบุคคล (HR)" } = body;
      const docNum = `WARN-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(
        1000 + Math.random() * 9000
      )}`;
      const res = await query(
        `INSERT INTO warning_notices (doc_number, employee_id, rule_id, title, body, trigger_summary, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending_ack') RETURNING *`,
        [docNum, Number(employeeId), ruleId ? Number(ruleId) : null, title, noticeBody, triggerSummary]
      );
      await sendPushToEmployee(Number(employeeId), {
        title: `⚠️ ${title}`,
        body: "กรุณาเปิดดูและกดรับทราบหนังสือแจ้งเตือนในแอป HRPay Pulse",
        url: "/?tab=selfservice&sub=warnings",
      });
      return NextResponse.json({ ok: true, notice: res.rows[0] });
    }

    // 3. Employee Acknowledges Warning Notice Popup
    if (action === "acknowledge_warning") {
      const { id, ackNote = "รับทราบและลงชื่อยืนยันผ่านระบบ" } = body;
      const res = await query(
        `UPDATE warning_notices
         SET status = 'acknowledged', acknowledged_at = NOW(), ack_note = $1
         WHERE id = $2 RETURNING *`,
        [ackNote, Number(id)]
      );
      return NextResponse.json({ ok: true, notice: res.rows[0] });
    }

    // 4. Submit Resignation / Complaint / Petition
    if (action === "submit_petition") {
      const {
        employeeId,
        petitionType = "complaint",
        subject,
        content,
        effectiveDate = null,
        isAnonymous = false,
      } = body;
      const prefix = petitionType === "resignation" ? "RES" : petitionType === "complaint" ? "CMP" : "REQ";
      const ticketNumber = `${prefix}-${Date.now().toString().slice(-6)}`;
      const res = await query(
        `INSERT INTO employee_petitions (ticket_number, employee_id, petition_type, subject, content, effective_date, is_anonymous)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [
          ticketNumber,
          Number(employeeId),
          petitionType,
          subject,
          content,
          effectiveDate || null,
          Boolean(isAnonymous),
        ]
      );
      await sendPushToRoles(["hr", "admin"], {
        title: petitionType === "resignation" ? `📝 มีคำขอแจ้งลาออกใหม่ (${ticketNumber})` : `📋 มีคำร้อง/เรื่องร้องเรียนใหม่ (${ticketNumber})`,
        body: `${subject}${effectiveDate ? ` • มีผลวันที่ ${effectiveDate}` : ""}`,
        url: "/?tab=hr&sub=compliance",
      });
      return NextResponse.json({ ok: true, petition: res.rows[0] });
    }

    // 5. Update Leave / WFH Policy
    if (action === "update_leave_policy") {
      const { id, minAdvanceDays, requireMedCertDays, allowPostMedCert, defaultQuota } = body;
      const res = await query(
        `UPDATE leave_policies
         SET min_advance_days=$1, require_med_cert_days=$2, allow_post_med_cert=$3, default_quota=$4
         WHERE id=$5 RETURNING *`,
        [
          Number(minAdvanceDays),
          Number(requireMedCertDays),
          Boolean(allowPostMedCert),
          Number(defaultQuota),
          Number(id),
        ]
      );
      return NextResponse.json({ ok: true, policy: res.rows[0] });
    }

    // 6. Submit WFH / Leave with Policy Validation
    if (action === "submit_leave_with_policy") {
      const {
        employeeId,
        leaveCode,
        startDate,
        endDate,
        daysCount = 1,
        reason = "",
        medCertUrl = "",
      } = body;

      const polRes = await query(`SELECT * FROM leave_policies WHERE leave_code = $1`, [leaveCode]);
      const policy = polRes.rows[0];

      if (policy && Number(policy.min_advance_days) > 0) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const start = new Date(startDate);
        const diffDays = Math.ceil((start.getTime() - today.getTime()) / 86400000);
        if (diffDays < Number(policy.min_advance_days)) {
          return NextResponse.json(
            {
              ok: false,
              error: `${policy.leave_name} ต้องยื่นแจ้งล่วงหน้าอย่างน้อย ${policy.min_advance_days} วัน (คุณแจ้งล่วงหน้า ${Math.max(
                0,
                diffDays
              )} วัน)`,
            },
            { status: 400 }
          );
        }
      }

      const needsMedCert =
        policy && Number(policy.require_med_cert_days) > 0 && Number(daysCount) >= Number(policy.require_med_cert_days);

      const medCertStatus = !needsMedCert
        ? "not_required"
        : medCertUrl
        ? "attached"
        : "pending_upload";

      // Resolve leave_type_id fallback
      const ltRes = await query(`SELECT id FROM leave_types LIMIT 1`);
      const leaveTypeId = ltRes.rows[0]?.id || 1;

      const ins = await query(
        `INSERT INTO leave_requests (
          employee_id, leave_type_id, start_date, end_date, days_count, reason, status, med_cert_url, med_cert_status
        ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8)
        RETURNING *`,
        [
          Number(employeeId),
          leaveTypeId,
          startDate,
          endDate,
          Number(daysCount),
          `[${policy?.leave_name || leaveCode}] ${reason}`,
          medCertUrl,
          medCertStatus,
        ]
      );

      return NextResponse.json({
        ok: true,
        leaveRequest: ins.rows[0],
        needsMedCert,
        medCertStatus,
      });
    }

    // 7. Attach Medical Certificate later (แนบใบรับรองแพทย์ย้อนหลัง)
    if (action === "attach_medical_cert") {
      const { leaveRequestId, medCertUrl } = body;
      const res = await query(
        `UPDATE leave_requests
         SET med_cert_url = $1, med_cert_status = 'attached'
         WHERE id = $2 RETURNING *`,
        [medCertUrl, Number(leaveRequestId)]
      );
      return NextResponse.json({ ok: true, leaveRequest: res.rows[0] });
    }
// 8. Delete Warning Rule
    if (action === "delete_warning_rule") {
      await query(`DELETE FROM warning_rules WHERE id = $1`, [Number(body.id)]);
      return NextResponse.json({ ok: true });
    }

    // 9. HR Reply & Update Resignation / Complaint Status
    if (action === "update_petition_status") {
      const { id, status = "resolved", hrReply = "", effectiveDate } = body;
      const res = await query(
        `UPDATE employee_petitions
         SET status = $1,
             hr_reply = $2,
             effective_date = COALESCE($4, effective_date)
         WHERE id = $3 RETURNING *`,
        [status, hrReply, Number(id), effectiveDate || null]
      );
      const petition = res.rows[0];

      if (petition && petition.petition_type === "resignation" && status === "resolved") {
        const todayIso = new Date().toISOString().slice(0, 10);
        const effDate = petition.effective_date
          ? new Date(petition.effective_date).toISOString().slice(0, 10)
          : todayIso;
        const isImmediateOrPast = effDate < todayIso;
        const reasonText = `${petition.subject || "แจ้งลาออก"}${
          petition.content ? ` — ${String(petition.content).slice(0, 200)}` : ""
        }`;

        if (isImmediateOrPast) {
          await query(
            `UPDATE employees
             SET status = 'resigned',
                 employment_status = 'resigned',
                 resign_effective_date = $1,
                 resigned_at = NOW(),
                 resign_reason = $2
             WHERE id = $3`,
            [effDate, reasonText, petition.employee_id]
          );
        } else {
          await query(
            `UPDATE employees
             SET resign_effective_date = $1,
                 resign_reason = $2
             WHERE id = $3`,
            [effDate, reasonText, petition.employee_id]
          );
        }

        await query(
          `INSERT INTO hr_actions (employee_id, action_type, old_value, new_data, effective_date, actor_name, note)
           VALUES ($1, 'resignation_approved', 'active', $2, $3, 'HR Admin', $4)`.replace("new_data", "new_value"),
          [
            petition.employee_id,
            isImmediateOrPast ? "resigned" : `scheduled_resign (${effDate})`,
            effDate,
            hrReply || reasonText,
          ]
        ).catch(() => {});

        await query(
          `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, new_data)
           VALUES ('HR Admin', 'employee', $1, 'RESIGNATION_APPROVED', $2)`,
          [String(petition.employee_id), `มีผลวันสุดท้าย: ${effDate} (${isImmediateOrPast ? "พ้นสภาพทันที" : "รอลงเวลาออกวันสุดท้าย"})`]
        );

        await query(
          `INSERT INTO notifications (employee_id, title, message, type)
           VALUES ($1, $2, $3, 'warning')`,
          [
            petition.employee_id,
            "อนุมัติคำขอลาออกเรียบร้อย",
            `วันทำงานวันสุดท้ายของคุณคือ ${effDate} หลังลงเวลาออกงานวันสุดท้ายเสร็จสิ้น บัญชีจะถูกปิดสิทธิ์และบันทึกสถานะลาออกอัตโนมัติ`,
          ]
        );
      }

      if (petition) {
        await sendPushToEmployee(Number(petition.employee_id), {
          title:
            petition.petition_type === "resignation"
              ? `คำขอลาออก: ${status === "resolved" ? "อนุมัติแล้ว" : "อัปเดตสถานะ"}`
              : `คำร้อง ${petition.ticket_number}: อัปเดตสถานะแล้ว`,
          body: String(hrReply || petition.subject || "ตรวจสอบรายละเอียดได้ในแอป HRPay Pulse").slice(0, 120),
          url: "/?tab=selfservice&sub=petition",
        });
      }

      return NextResponse.json({ ok: true, petition });
    }
    return NextResponse.json({ ok: false, error: "Unknown compliance action" }, { status: 400 });
  } catch (error) {
    console.error("Compliance POST error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Compliance operation failed" },
      { status: 500 }
    );
  }
}