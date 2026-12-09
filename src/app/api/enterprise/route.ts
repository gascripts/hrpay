import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { sendPushToAll, sendPushToEmployee } from "@/lib/push";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { action, payload } = body;

    switch (action) {
      case "upsert_company": {
        const {
          id,
          name,
          code,
          taxId = "",
          address = "",
          branchCode = "00000",
          branchName = "สำนักงานใหญ่",
          parentCompanyId = null,
        } = payload;
        if (id) {
          const res = await query(
            `UPDATE companies
             SET name=$1, code=$2, tax_id=$3, address=$4, branch_code=$5, branch_name=$6, parent_company_id=$7
             WHERE id=$8 RETURNING *`,
            [name, code, taxId, address, branchCode, branchName, parentCompanyId ? Number(parentCompanyId) : null, Number(id)]
          );
          return NextResponse.json({ ok: true, company: res.rows[0] });
        }
        const res = await query(
          `INSERT INTO companies (name, code, tax_id, address, branch_code, branch_name, parent_company_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [name, code, taxId, address, branchCode, branchName, parentCompanyId ? Number(parentCompanyId) : null]
        );
        return NextResponse.json({ ok: true, company: res.rows[0] });
      }

      case "upsert_roster": {
        const { employeeId, rosterDate, shiftId } = payload;
        const res = await query(
          `INSERT INTO shift_rosters (employee_id, roster_date, shift_id)
           VALUES ($1,$2,$3)
           ON CONFLICT (employee_id, roster_date) DO UPDATE SET shift_id = $3
           RETURNING *`,
          [Number(employeeId), rosterDate, Number(shiftId)]
        );
        return NextResponse.json({ ok: true, roster: res.rows[0] });
      }

      case "create_announcement": {
        const { title, content, category = "news", isPopup = false, createdBy = "HR Team" } = payload;
        const res = await query(
          `INSERT INTO announcements (title, content, category, is_popup, created_by)
           VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [title, content, category, Boolean(isPopup), createdBy]
        );
        await sendPushToAll({
          title: `📢 ประกาศองค์กร: ${title}`,
          body: String(content || "").slice(0, 120),
          url: "/?tab=attendance",
        });
        return NextResponse.json({ ok: true, announcement: res.rows[0] });
      }

      case "create_policy": {
        const { title, category, summary = "", attachmentUrl = "" } = payload;
        const res = await query(
          `INSERT INTO company_policies (title, category, summary, attachment_url)
           VALUES ($1,$2,$3,$4) RETURNING *`,
          [title, category, summary, attachmentUrl]
        );
        return NextResponse.json({ ok: true, policy: res.rows[0] });
      }

      case "acknowledge_policy": {
        const res = await query(
          `UPDATE company_policies SET acknowledged_count = acknowledged_count + 1 WHERE id = $1 RETURNING *`,
          [Number(payload.id)]
        );
        return NextResponse.json({ ok: true, policy: res.rows[0] });
      }

      case "create_employee_doc": {
        const { employeeId, docName, category, expiryDate = null } = payload;
        const status =
          expiryDate && new Date(expiryDate) < new Date()
            ? "expired"
            : expiryDate && (new Date(expiryDate).getTime() - Date.now()) / 86400000 < 30
            ? "expiring"
            : "valid";
        const res = await query(
          `INSERT INTO employee_documents (employee_id, doc_name, category, expiry_date, status)
           VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [Number(employeeId), docName, category, expiryDate || null, status]
        );
        return NextResponse.json({ ok: true, document: res.rows[0] });
      }

      case "create_hr_action": {
        const { employeeId, actionType, oldValue = "", newValue = "", effectiveDate, actorName = "HR Admin", note = "" } = payload;
        const res = await query(
          `INSERT INTO hr_actions (employee_id, action_type, old_value, new_value, effective_date, actor_name, note)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [Number(employeeId), actionType, oldValue, newValue, effectiveDate, actorName, note]
        );
        await query(
          `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, old_data, new_data)
           VALUES ($1, 'employee', $2, $3, $4, $5)`,
          [actorName, String(employeeId), actionType, oldValue, newValue]
        );
        return NextResponse.json({ ok: true, hrAction: res.rows[0] });
      }

      case "create_warning": {
        const { employeeId, severity = "written_1", subject, details = "", correctiveAction = "", issuedDate } = payload;
        const res = await query(
          `INSERT INTO warning_letters (employee_id, severity, subject, details, corrective_action, issued_date)
           VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [Number(employeeId), severity, subject, details, correctiveAction, issuedDate || new Date().toISOString().slice(0, 10)]
        );
        await query(
          `INSERT INTO notifications (employee_id, title, message, type)
           VALUES ($1, $2, $3, 'warning')`,
          [Number(employeeId), `แจ้งเตือนจดหมายเตือน: ${subject}`, correctiveAction || details]
        );
        await sendPushToEmployee(Number(employeeId), {
          title: `⚠️ จดหมายเตือน: ${subject}`,
          body: String(correctiveAction || details || "กรุณาตรวจสอบในระบบ HRPay Pulse").slice(0, 120),
          url: "/?tab=selfservice&sub=warnings",
        });
        return NextResponse.json({ ok: true, warning: res.rows[0] });
      }

      case "create_loan": {
        const { employeeId, principalAmount, monthlyInstallment, interestRate = 0 } = payload;
        const res = await query(
          `INSERT INTO employee_loans (employee_id, principal_amount, monthly_installment, remaining_balance, interest_rate, status)
           VALUES ($1,$2,$3,$2,$4,'active') RETURNING *`,
          [Number(employeeId), Number(principalAmount), Number(monthlyInstallment), Number(interestRate)]
        );
        return NextResponse.json({ ok: true, loan: res.rows[0] });
      }

      case "upsert_kpi": {
        const { employeeId, period = "Q4/2026", kpiTitle, targetScore = 100, actualScore = 85, competencyScore = 4.2, idpGoal = "", status = "submitted" } = payload;
        const res = await query(
          `INSERT INTO kpi_evaluations (employee_id, period, kpi_title, target_score, actual_score, competency_score, idp_goal, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [Number(employeeId), period, kpiTitle, Number(targetScore), Number(actualScore), Number(competencyScore), idpGoal, status]
        );
        return NextResponse.json({ ok: true, evaluation: res.rows[0] });
      }

      case "create_job": {
        const { title, departmentName, employmentType = "Full-time", location = "Bangkok", salaryRange = "", description = "" } = payload;
        const res = await query(
          `INSERT INTO job_postings (title, department_name, employment_type, location, salary_range, description, status)
           VALUES ($1,$2,$3,$4,$5,$6,'open') RETURNING *`,
          [title, departmentName, employmentType, location, salaryRange, description]
        );
        return NextResponse.json({ ok: true, job: res.rows[0] });
      }

      case "create_applicant": {
        const { jobId, fullName, email, phone = "", skills = "", experienceYears = 2 } = payload;
        const aiMatchScore = Math.min(98, 72 + Math.min(Number(experienceYears) * 4, 16) + (skills.split(",").length * 3));
        const res = await query(
          `INSERT INTO job_applicants (job_id, full_name, email, phone, skills, experience_years, ai_match_score, stage)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'applied') RETURNING *`,
          [Number(jobId), fullName, email, phone, skills, Number(experienceYears), aiMatchScore]
        );
        return NextResponse.json({ ok: true, applicant: res.rows[0] });
      }

      case "update_applicant_stage": {
        const { id, stage, interviewDate = null } = payload;
        const res = await query(
          `UPDATE job_applicants SET stage=$1, interview_date=COALESCE($2, interview_date) WHERE id=$3 RETURNING *`,
          [stage, interviewDate, Number(id)]
        );
        return NextResponse.json({ ok: true, applicant: res.rows[0] });
      }

      case "convert_applicant_to_employee": {
        const { applicantId } = payload;
        const appRes = await query(`SELECT * FROM job_applicants WHERE id = $1`, [Number(applicantId)]);
        if (appRes.rows.length === 0) return NextResponse.json({ ok: false, error: "ไม่พบผู้สมัคร" }, { status: 404 });
        const app = appRes.rows[0];
        const code = `EMP-${Math.floor(200 + Math.random() * 799)}`;
        const probEnd = new Date(Date.now() + 119 * 86400000).toISOString().slice(0, 10);
        const empRes = await query(
          `INSERT INTO employees (emp_code, full_name, email, phone, role, emp_level, employment_status, probation_days, probation_end_date, probation_status, company_id, department_id, position, skills, avatar_color)
           VALUES ($1,$2,$3,$4,'employee','Junior','probation',119,$5,'in_probation',1,2,'New Hire',$6,'#10b981') RETURNING *`,
          [code, app.full_name, app.email, app.phone, probEnd, app.skills]
        );
        await query(`UPDATE job_applicants SET stage='hired' WHERE id=$1`, [Number(applicantId)]);
        return NextResponse.json({ ok: true, employee: empRes.rows[0] });
      }

      case "upsert_eval_template": {
        const { id, name, targetType = "probation", passingScore = 70, criteria = [] } = payload;
        if (id) {
          const res = await query(
            `UPDATE evaluation_templates SET name=$1, target_type=$2, passing_score=$3, criteria=$4::jsonb WHERE id=$5 RETURNING *`,
            [name, targetType, Number(passingScore), JSON.stringify(criteria), Number(id)]
          );
          return NextResponse.json({ ok: true, template: res.rows[0] });
        }
        const res = await query(
          `INSERT INTO evaluation_templates (name, target_type, passing_score, criteria) VALUES ($1,$2,$3,$4::jsonb) RETURNING *`,
          [name, targetType, Number(passingScore), JSON.stringify(criteria)]
        );
        return NextResponse.json({ ok: true, template: res.rows[0] });
      }

      case "delete_eval_template": {
        await query(`DELETE FROM evaluation_templates WHERE id = $1`, [Number(payload.id)]);
        return NextResponse.json({ ok: true });
      }

      case "submit_probation_eval": {
        const {
          employeeId,
          templateId = null,
          templateName = "แบบประเมินทดลองงาน",
          evaluatorId = null,
          evaluatorName = "HR / หัวหน้างาน",
          scores = {},
          totalScore = 0,
          outcome = "passed",
          extendDays = 0,
          feedback = "",
        } = payload;

        const evalRes = await query(
          `INSERT INTO probation_evaluations (
            employee_id, template_id, template_name, evaluator_id, evaluator_name,
            scores, total_score, outcome, extend_days, feedback
          ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) RETURNING *`,
          [
            Number(employeeId),
            templateId ? Number(templateId) : null,
            templateName,
            evaluatorId ? Number(evaluatorId) : null,
            evaluatorName,
            JSON.stringify(scores),
            Number(totalScore),
            outcome,
            Number(extendDays || 0),
            feedback,
          ]
        );

        const empRes = await query(`SELECT * FROM employees WHERE id = $1`, [Number(employeeId)]);
        const emp = empRes.rows[0];

        if (outcome === "passed") {
          await query(
            `UPDATE employees SET employment_status = 'active', probation_status = 'passed' WHERE id = $1`,
            [Number(employeeId)]
          );
          await query(
            `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'success')`,
            [
              Number(employeeId),
              "ยินดีด้วย! คุณผ่านการทดลองงานแล้ว 🎉",
              `คะแนนประเมิน ${totalScore}% (${templateName}) • สถานะปรับเป็นพนักงานประจำ`,
            ]
          );
          await query(
            `INSERT INTO notifications (employee_id, title, message, type) VALUES (1,$1,$2,'success')`,
            [
              `ผลการประเมินทดลองงาน: ${emp?.full_name || employeeId} (ผ่าน)`,
              `คะแนน ${totalScore}% • ปรับสถานะเป็นพนักงานประจำเรียบร้อย`,
            ]
          );
        } else if (outcome === "extended") {
          const days = Number(extendDays || 30);
          await query(
            `UPDATE employees
             SET employment_status = 'probation',
                 probation_status = 'extended',
                 probation_end_date = COALESCE(probation_end_date, CURRENT_DATE) + ($2 || ' days')::interval
             WHERE id = $1`,
            [Number(employeeId), days]
          );
          await query(
            `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'warning')`,
            [
              Number(employeeId),
              `แจ้งขยายเวลาทดลองงานอีก ${days} วัน`,
              `คะแนนประเมิน ${totalScore}% • ${feedback || "กรุณาพัฒนาตามข้อเสนอแนะ"}`,
            ]
          );
        } else {
          await query(
            `UPDATE employees SET employment_status = 'resigned', probation_status = 'failed' WHERE id = $1`,
            [Number(employeeId)]
          );
          await query(
            `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'error')`,
            [
              Number(employeeId),
              "แจ้งผลการประเมินทดลองงาน: ไม่ผ่านการทดลองงาน",
              `คะแนนประเมิน ${totalScore}% • ${feedback || "กรุณาติดต่อฝ่ายบุคคล"}`,
            ]
          );
          await query(
            `INSERT INTO notifications (employee_id, title, message, type) VALUES (1,$1,$2,'warning')`,
            [
              `ไม่ผ่านทดลองงาน: ${emp?.full_name || employeeId}`,
              `คะแนน ${totalScore}% • สามารถออกใบเตือนหรือดำเนินการพ้นสภาพได้`,
            ]
          );
        }

        await sendPushToEmployee(Number(employeeId), {
          title:
            outcome === "passed"
              ? "ยินดีด้วย! คุณผ่านการทดลองงานแล้ว 🎉"
              : outcome === "extended"
              ? `แจ้งขยายเวลาทดลองงานอีก ${Number(extendDays || 30)} วัน`
              : "แจ้งผลการประเมินทดลองงาน",
          body: `คะแนนประเมิน ${totalScore}% (${templateName})`,
        });

        await query(
          `INSERT INTO hr_actions (employee_id, action_type, old_value, new_value, actor_name, note)
           VALUES ($1, 'status_change', $2, $3, $4, $5)`,
          [
            Number(employeeId),
            emp?.probation_status || "in_probation",
            outcome,
            evaluatorName,
            `ผลประเมินทดลองงาน (${totalScore}%): ${feedback}`,
          ]
        );

        await query(
          `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, old_data, new_data)
           VALUES ($1, 'probation', $2, 'probation_evaluation', $3, $4)`,
          [evaluatorName, String(employeeId), emp?.probation_status || "in_probation", `${outcome} (${totalScore}%)`]
        );

        return NextResponse.json({ ok: true, evaluation: evalRes.rows[0] });
      }

      default:
        return NextResponse.json({ ok: false, error: `Unknown enterprise action: ${action}` }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Enterprise API failed" },
      { status: 500 }
    );
  }
}