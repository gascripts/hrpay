import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { hashPassword } from "@/app/api/auth/route";
import { assertBranchQuota, assertEmployeeQuota } from "@/lib/license-guard";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { action } = body;

    // ═══════════════════════════════════════════════
    // 1. MULTI-COMPANY & BRANCH MANAGEMENT
    // ═══════════════════════════════════════════════
    if (action === "upsert_company") {
      const { id, name, taxId, address, phone, logoUrl, isActive } = body;
      if (!name) return NextResponse.json({ error: "กรุณาระบุชื่อบริษัท" }, { status: 400 });
      if (id) {
        await query(
          `UPDATE hr_companies SET name=$1, tax_id=$2, address=$3, phone=$4, logo_url=$5, is_active=$6, updated_at=NOW() WHERE id=$7`,
          [name, taxId || null, address || null, phone || null, logoUrl || null, isActive ?? true, id]
        );
      } else {
        await query(
          `INSERT INTO hr_companies (name, tax_id, address, phone, logo_url) VALUES ($1,$2,$3,$4,$5)`,
          [name, taxId || null, address || null, phone || null, logoUrl || null]
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === "delete_company") {
      await query(`DELETE FROM hr_companies WHERE id = $1`, [body.id]);
      return NextResponse.json({ success: true });
    }

    if (action === "upsert_branch") {
      const {
        id, companyId, branchCode, branchName, address,
        latitude, longitude, geofenceRadiusMeters,
        wifiSsid, publicIpRange, isActive,
        scheduleType, customWorkStart, customWorkEnd,
        customBreakMinutes, customLateGraceMinutes, customWorkDays,
        customOtMultiplier, customHolidayMultiplier,
      } = body;
      if (!branchCode || !branchName) {
        return NextResponse.json({ error: "กรุณาระบุรหัสและชื่อสาขา" }, { status: 400 });
      }
      if (id) {
        await query(
          `UPDATE hr_branches SET
             company_id=$1, branch_code=$2, branch_name=$3, address=$4,
             latitude=$5, longitude=$6, geofence_radius_meters=$7,
             wifi_ssid=$8, public_ip_range=$9, is_active=$10,
             schedule_type=$11, custom_work_start=$12, custom_work_end=$13,
             custom_break_minutes=$14, custom_late_grace_minutes=$15, custom_work_days=$16,
             custom_ot_multiplier=$17, custom_holiday_multiplier=$18
           WHERE id=$19`,
          [
            companyId || null, branchCode.trim(), branchName.trim(), address || null,
            latitude ?? null, longitude ?? null, Number(geofenceRadiusMeters || 200),
            wifiSsid || null, publicIpRange || null, isActive ?? true,
            scheduleType || "company",
            customWorkStart || null,
            customWorkEnd || null,
            customBreakMinutes !== undefined && customBreakMinutes !== null && customBreakMinutes !== "" ? Number(customBreakMinutes) : null,
            customLateGraceMinutes !== undefined && customLateGraceMinutes !== null && customLateGraceMinutes !== "" ? Number(customLateGraceMinutes) : null,
            customWorkDays || null,
            customOtMultiplier !== undefined && customOtMultiplier !== null && customOtMultiplier !== "" ? Number(customOtMultiplier) : null,
            customHolidayMultiplier !== undefined && customHolidayMultiplier !== null && customHolidayMultiplier !== "" ? Number(customHolidayMultiplier) : null,
            id,
          ]
        );
      } else {
        const targetCompanyId = String(companyId || "1");
        try {
          await assertBranchQuota(targetCompanyId);
        } catch (quotaErr) {
          return NextResponse.json(
            { error: quotaErr instanceof Error ? quotaErr.message : "เกินโควตาสาขาตามแพ็กเกจ License" },
            { status: 403 }
          );
        }

        await query(
          `INSERT INTO hr_branches (
             company_id, branch_code, branch_name, address,
             latitude, longitude, geofence_radius_meters, wifi_ssid, public_ip_range,
             schedule_type, custom_work_start, custom_work_end,
             custom_break_minutes, custom_late_grace_minutes, custom_work_days,
             custom_ot_multiplier, custom_holiday_multiplier
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
          [
            companyId || 1, branchCode.trim(), branchName.trim(), address || null,
            latitude ?? null, longitude ?? null, Number(geofenceRadiusMeters || 200),
            wifiSsid || null, publicIpRange || null,
            scheduleType || "company",
            customWorkStart || null,
            customWorkEnd || null,
            customBreakMinutes !== undefined && customBreakMinutes !== null && customBreakMinutes !== "" ? Number(customBreakMinutes) : null,
            customLateGraceMinutes !== undefined && customLateGraceMinutes !== null && customLateGraceMinutes !== "" ? Number(customLateGraceMinutes) : null,
            customWorkDays || null,
            customOtMultiplier !== undefined && customOtMultiplier !== null && customOtMultiplier !== "" ? Number(customOtMultiplier) : null,
            customHolidayMultiplier !== undefined && customHolidayMultiplier !== null && customHolidayMultiplier !== "" ? Number(customHolidayMultiplier) : null,
          ]
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === "delete_branch") {
      await query(`DELETE FROM hr_branches WHERE id = $1`, [body.id]);
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 2. EMPLOYEE DOCUMENTS & EXPIRE ALERTS
    // ═══════════════════════════════════════════════
    if (action === "add_document") {
      const { employeeId, docType, docTitle, docNumber, fileUrl, issueDate, expiryDate, notes } = body;
      if (!employeeId || !docTitle) {
        return NextResponse.json({ error: "กรุณาระบุชื่อเอกสาร" }, { status: 400 });
      }
      await query(
        `INSERT INTO hr_employee_documents (employee_id, doc_type, doc_title, doc_number, file_url, issue_date, expiry_date, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [employeeId, docType || "other", docTitle, docNumber || null, fileUrl || null, issueDate || null, expiryDate || null, notes || null]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "delete_document") {
      await query(`DELETE FROM hr_employee_documents WHERE id = $1`, [body.id]);
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 3. SHIFT SWAPS (แลกกะทำงาน)
    // ═══════════════════════════════════════════════
    if (action === "request_shift_swap") {
      const { requesterId, targetEmployeeId, swapDate, requesterShiftId, targetShiftId, reason } = body;
      if (!requesterId || !targetEmployeeId || !swapDate) {
        return NextResponse.json({ error: "กรุณากรอกข้อมูลการแลกกะให้ครบ" }, { status: 400 });
      }
      await query(
        `INSERT INTO hr_shift_swaps (requester_id, target_employee_id, swap_date, requester_shift_id, target_shift_id, reason)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [requesterId, targetEmployeeId, swapDate, requesterShiftId || null, targetShiftId || null, reason || ""]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "respond_shift_swap") {
      const { id, status, approverId } = body;
      // status: peer_accepted | peer_rejected | approved | rejected
      await query(
        `UPDATE hr_shift_swaps SET status = $1, approved_by = $2, updated_at = NOW() WHERE id = $3`,
        [status, approverId || null, id]
      );
      // ถ้าอนุมัติแล้ว ให้สลับ shift ใน hr_shift_assignments
      if (status === "approved") {
        const swapRes = await query(`SELECT * FROM hr_shift_swaps WHERE id = $1`, [id]);
        if (swapRes.rows.length > 0) {
          const s = swapRes.rows[0];
          if (s.target_shift_id) {
            await query(
              `INSERT INTO hr_shift_assignments (employee_id, work_date, shift_id, note)
               VALUES ($1,$2,$3,'สลับกะทำงาน')
               ON CONFLICT (employee_id, work_date) DO UPDATE SET shift_id = EXCLUDED.shift_id`,
              [s.requester_id, s.swap_date, s.target_shift_id]
            );
          }
          if (s.requester_shift_id) {
            await query(
              `INSERT INTO hr_shift_assignments (employee_id, work_date, shift_id, note)
               VALUES ($1,$2,$3,'สลับกะทำงาน')
               ON CONFLICT (employee_id, work_date) DO UPDATE SET shift_id = EXCLUDED.shift_id`,
              [s.target_employee_id, s.swap_date, s.requester_shift_id]
            );
          }
        }
      }
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 4. TIME CORRECTIONS (ขอแก้ไขเวลาเข้า-ออก)
    // ═══════════════════════════════════════════════
    if (action === "request_time_correction") {
      const { employeeId, workDate, requestedClockIn, requestedClockOut, reason } = body;
      if (!employeeId || !workDate || !reason) {
        return NextResponse.json({ error: "กรุณาระบุวันที่และเหตุผลการขอแก้ไขเวลา" }, { status: 400 });
      }
      await query(
        `INSERT INTO hr_time_corrections (employee_id, work_date, requested_clock_in, requested_clock_out, reason)
         VALUES ($1,$2,$3,$4,$5)`,
        [employeeId, workDate, requestedClockIn || null, requestedClockOut || null, reason]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "review_time_correction") {
      const { id, status, approverId } = body;
      await query(
        `UPDATE hr_time_corrections SET status=$1, approved_by=$2, updated_at=NOW() WHERE id=$3`,
        [status, approverId || null, id]
      );
      if (status === "approved") {
        const tcRes = await query(`SELECT * FROM hr_time_corrections WHERE id=$1`, [id]);
        if (tcRes.rows.length > 0) {
          const tc = tcRes.rows[0];
          const existing = await query(
            `SELECT id FROM hr_attendance WHERE employee_id=$1 AND work_date=$2`,
            [tc.employee_id, tc.work_date]
          );
          if (existing.rows.length > 0) {
            await query(
              `UPDATE hr_attendance SET
                 clock_in = COALESCE($1, clock_in),
                 clock_out = COALESCE($2, clock_out),
                 status = 'present',
                 late_minutes = 0,
                 notes = COALESCE(notes,'') || ' [แก้ไขเวลาที่อนุมัติแล้ว]'
               WHERE id = $3`,
              [tc.requested_clock_in, tc.requested_clock_out, existing.rows[0].id]
            );
          } else {
            await query(
              `INSERT INTO hr_attendance (employee_id, work_date, clock_in, clock_out, status, notes)
               VALUES ($1,$2,$3,$4,'present','สร้างจากคำขอแก้ไขเวลาที่อนุมัติ')`,
              [tc.employee_id, tc.work_date, tc.requested_clock_in, tc.requested_clock_out]
            );
          }
        }
      }
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 5. EXPENSE CLAIMS (เบิกค่าใช้จ่าย / เดินทาง)
    // ═══════════════════════════════════════════════
    if (action === "submit_expense") {
      const { employeeId, expenseDate, category, title, amount, receiptUrl, notes } = body;
      if (!employeeId || !title || !amount) {
        return NextResponse.json({ error: "กรุณาระบุรายการและจำนวนเงินที่เบิก" }, { status: 400 });
      }
      await query(
        `INSERT INTO hr_expense_claims (employee_id, expense_date, category, title, amount, receipt_url, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [employeeId, expenseDate || new Date().toISOString().slice(0, 10), category || "general", title, Number(amount), receiptUrl || null, notes || null]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "review_expense") {
      const { id, status, approverId, payrollMonth } = body;
      await query(
        `UPDATE hr_expense_claims SET status=$1, approved_by=$2, payroll_month=COALESCE($3, payroll_month), updated_at=NOW() WHERE id=$4`,
        [status, approverId || null, payrollMonth || null, id]
      );
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 6. COMPANY ASSETS (ทรัพย์สินบริษัท)
    // ═══════════════════════════════════════════════
    if (action === "upsert_asset") {
      const { id, assetCode, assetName, category, serialNumber, assignedTo, assignedDate, status, notes } = body;
      if (!assetCode || !assetName) {
        return NextResponse.json({ error: "กรุณาระบุรหัสและชื่อทรัพย์สิน" }, { status: 400 });
      }
      if (id) {
        await query(
          `UPDATE hr_assets SET asset_code=$1, asset_name=$2, category=$3, serial_number=$4, assigned_to=$5, assigned_date=$6, status=$7, notes=$8 WHERE id=$9`,
          [assetCode, assetName, category || "equipment", serialNumber || null, assignedTo || null, assignedDate || null, status || (assignedTo ? "assigned" : "available"), notes || null, id]
        );
      } else {
        await query(
          `INSERT INTO hr_assets (asset_code, asset_name, category, serial_number, assigned_to, assigned_date, status, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [assetCode, assetName, category || "equipment", serialNumber || null, assignedTo || null, assignedDate || null, status || (assignedTo ? "assigned" : "available"), notes || null]
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === "delete_asset") {
      await query(`DELETE FROM hr_assets WHERE id=$1`, [body.id]);
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 7. KPI / OKR PERFORMANCE REVIEWS
    // ═══════════════════════════════════════════════
    if (action === "upsert_review") {
      const { id, employeeId, reviewerId, periodLabel, scoreAttendance, scoreQuality, scoreTeamwork, scoreInitiative, bonusSuggestion, comments, status } = body;
      const scores = [scoreAttendance, scoreQuality, scoreTeamwork, scoreInitiative].map(Number);
      const total = Number((scores.reduce((a, b) => a + b, 0) / 4).toFixed(2));
      if (id) {
        await query(
          `UPDATE hr_performance_reviews SET period_label=$1, score_attendance=$2, score_quality=$3, score_teamwork=$4, score_initiative=$5, total_score=$6, bonus_suggestion=$7, comments=$8, status=$9 WHERE id=$10`,
          [periodLabel, scores[0], scores[1], scores[2], scores[3], total, Number(bonusSuggestion || 0), comments || null, status || "submitted", id]
        );
      } else {
        await query(
          `INSERT INTO hr_performance_reviews (employee_id, reviewer_id, period_label, score_attendance, score_quality, score_teamwork, score_initiative, total_score, bonus_suggestion, comments, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [employeeId, reviewerId || null, periodLabel || "2026-Q1", scores[0], scores[1], scores[2], scores[3], total, Number(bonusSuggestion || 0), comments || null, status || "submitted"]
        );
      }
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 8. TRAINING & CERTIFICATIONS
    // ═══════════════════════════════════════════════
    if (action === "add_training") {
      const { employeeId, courseName, provider, completedDate, expiryDate, score, certificateUrl } = body;
      await query(
        `INSERT INTO hr_training_records (employee_id, course_name, provider, completed_date, expiry_date, score, certificate_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [employeeId, courseName, provider || null, completedDate || null, expiryDate || null, score ? Number(score) : null, certificateUrl || null]
      );
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 9. RECRUITMENT & APPLICANT TRACKING (ATS)
    // ═══════════════════════════════════════════════
    if (action === "upsert_job") {
      const { id, title, department, branchId, employmentType, salaryRange, status, description } = body;
      if (id) {
        await query(
          `UPDATE hr_job_openings SET title=$1, department=$2, branch_id=$3, employment_type=$4, salary_range=$5, status=$6, description=$7 WHERE id=$8`,
          [title, department || null, branchId || null, employmentType || "full_time", salaryRange || null, status || "open", description || null, id]
        );
      } else {
        await query(
          `INSERT INTO hr_job_openings (title, department, branch_id, employment_type, salary_range, status, description)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [title, department || null, branchId || null, employmentType || "full_time", salaryRange || null, status || "open", description || null]
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === "add_applicant") {
      const { jobId, fullName, phone, email, expectedSalary, notes } = body;
      await query(
        `INSERT INTO hr_job_applicants (job_id, full_name, phone, email, expected_salary, notes)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [jobId || null, fullName, phone || null, email || null, Number(expectedSalary || 0), notes || null]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "update_applicant_stage") {
      const { id, stage, interviewDate, notes, convertToEmployee } = body;
      await query(
        `UPDATE hr_job_applicants SET stage=$1, interview_date=COALESCE($2, interview_date), notes=COALESCE($3, notes) WHERE id=$4`,
        [stage, interviewDate || null, notes || null, id]
      );
      // One-Click Convert ผู้สมัครที่ผ่านเป็นพนักงานใหม่ทันที
      if (convertToEmployee) {
        const appRes = await query(`SELECT * FROM hr_job_applicants WHERE id=$1`, [id]);
        if (appRes.rows.length > 0) {
          const ap = appRes.rows[0];
          const targetCompanyId = String(body.companyId || "1");
          try {
            await assertEmployeeQuota(targetCompanyId);
          } catch (quotaErr) {
            return NextResponse.json(
              { error: quotaErr instanceof Error ? quotaErr.message : "เกินโควตาพนักงานตามแพ็กเกจ License" },
              { status: 403 }
            );
          }

          const code = `EMP-${String(Date.now()).slice(-4)}`;
          await query(
            `INSERT INTO hr_employees (employee_code, username, password_hash, full_name, phone, email, position, base_salary, hire_date, role, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_DATE,'employee','active')`,
            [code, code.toLowerCase(), hashPassword("1234"), ap.full_name, ap.phone, ap.email, body.position || "พนักงานใหม่", Number(ap.expected_salary || 15000)]
          );
          await query(`UPDATE hr_job_applicants SET stage='hired' WHERE id=$1`, [id]);
        }
      }
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 10. ONBOARDING & OFFBOARDING CHECKLISTS
    // ═══════════════════════════════════════════════
    if (action === "add_checklist") {
      const { employeeId, flowType, taskTitle, assignedDept, dueDate } = body;
      await query(
        `INSERT INTO hr_onboarding_checklists (employee_id, flow_type, task_title, assigned_dept, due_date)
         VALUES ($1,$2,$3,$4,$5)`,
        [employeeId, flowType || "onboarding", taskTitle, assignedDept || "HR", dueDate || null]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "toggle_checklist") {
      await query(
        `UPDATE hr_onboarding_checklists SET is_completed = NOT is_completed, completed_at = CASE WHEN NOT is_completed THEN NOW() ELSE NULL END WHERE id=$1`,
        [body.id]
      );
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 11. TAX DEDUCTIONS (ค่าลดหย่อนภาษีรายบุคคล)
    // ═══════════════════════════════════════════════
    if (action === "save_tax_deduction") {
      const { employeeId, taxYear, personalAllowance, spouseAllowance, childCount, parentAllowance, lifeInsurance, healthInsurance, pvdContribution, rmfSsfAmount, homeLoanInterest } = body;
      await query(
        `INSERT INTO hr_tax_deductions (employee_id, tax_year, personal_allowance, spouse_allowance, child_count, parent_allowance, life_insurance, health_insurance, pvd_contribution, rmf_ssf_amount, home_loan_interest, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
         ON CONFLICT (employee_id, tax_year) DO UPDATE SET
           personal_allowance=EXCLUDED.personal_allowance, spouse_allowance=EXCLUDED.spouse_allowance,
           child_count=EXCLUDED.child_count, parent_allowance=EXCLUDED.parent_allowance,
           life_insurance=EXCLUDED.life_insurance, health_insurance=EXCLUDED.health_insurance,
           pvd_contribution=EXCLUDED.pvd_contribution, rmf_ssf_amount=EXCLUDED.rmf_ssf_amount,
           home_loan_interest=EXCLUDED.home_loan_interest, updated_at=NOW()`,
        [
          employeeId, Number(taxYear || 2026),
          Number(personalAllowance ?? 60000), Number(spouseAllowance || 0),
          Number(childCount || 0), Number(parentAllowance || 0),
          Number(lifeInsurance || 0), Number(healthInsurance || 0),
          Number(pvdContribution || 0), Number(rmfSsfAmount || 0),
          Number(homeLoanInterest || 0),
        ]
      );
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 12. PVD (กองทุนสำรองเลี้ยงชีพ)
    // ═══════════════════════════════════════════════
    if (action === "save_pvd") {
      const { employeeId, isEnrolled, employeeRatePercent, employerRatePercent, joinDate } = body;
      await query(
        `INSERT INTO hr_pvd_accounts (employee_id, is_enrolled, employee_rate_percent, employer_rate_percent, join_date)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (employee_id) DO UPDATE SET
           is_enrolled=EXCLUDED.is_enrolled, employee_rate_percent=EXCLUDED.employee_rate_percent,
           employer_rate_percent=EXCLUDED.employer_rate_percent, join_date=COALESCE(EXCLUDED.join_date, hr_pvd_accounts.join_date)`,
        [employeeId, isEnrolled ?? true, Number(employeeRatePercent || 3), Number(employerRatePercent || 3), joinDate || null]
      );
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 13. COMPLIANCE & PDPA CONSENT
    // ═══════════════════════════════════════════════
    if (action === "record_pdpa") {
      const { employeeId, policyVersion } = body;
      await query(
        `INSERT INTO hr_pdpa_consents (employee_id, policy_version, consented) VALUES ($1,$2,true)`,
        [employeeId, policyVersion || "v1.0-2026"]
      );
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 14. ANNOUNCEMENTS & EXECUTIVE RED BOX
    // ═══════════════════════════════════════════════
    if (action === "create_announcement") {
      const { title, content, priority, targetBranchId, createdBy } = body;
      await query(
        `INSERT INTO hr_announcements (title, content, priority, target_branch_id, created_by)
         VALUES ($1,$2,$3,$4,$5)`,
        [title, content, priority || "normal", targetBranchId || null, createdBy || null]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "delete_announcement") {
      await query(`DELETE FROM hr_announcements WHERE id=$1`, [body.id]);
      return NextResponse.json({ success: true });
    }

    if (action === "submit_complaint") {
      const { category, subject, message, attachmentUrl } = body;
      if (!subject || !message) {
        return NextResponse.json({ error: "กรุณากรอกหัวข้อและรายละเอียด" }, { status: 400 });
      }
      await query(
        `INSERT INTO hr_complaints (category, subject, message, attachment_url) VALUES ($1,$2,$3,$4)`,
        [category || "general", subject, message, attachmentUrl || null]
      );
      return NextResponse.json({ success: true });
    }

    if (action === "reply_complaint") {
      const { id, status, executiveReply } = body;
      await query(
        `UPDATE hr_complaints SET status=$1, executive_reply=$2, updated_at=NOW() WHERE id=$3`,
        [status || "resolved", executiveReply || "", id]
      );
      return NextResponse.json({ success: true });
    }

    // ═══════════════════════════════════════════════
    // 15. EXPORT BANK / SSO / TAX FILES
    // ═══════════════════════════════════════════════
    if (action === "export_file") {
      const { exportType, periodMonth } = body;
      const payRes = await query(
        `SELECT p.*, e.employee_code, e.full_name, e.bank_name, e.bank_account, e.tax_id, e.sso_number
         FROM hr_payroll_records p
         JOIN hr_employees e ON e.id = p.employee_id
         WHERE p.period_month = $1
         ORDER BY e.employee_code ASC`,
        [periodMonth]
      );

      let csvContent = "";
      let filename = `${exportType}_${periodMonth}.csv`;

      if (exportType === "bank_transfer") {
        csvContent = "\uFEFFรหัสพนักงาน,ชื่อ-สกุล,ธนาคาร,เลขที่บัญชี,ยอดโอนสุทธิ(บาท),หมายเหตุ\n";
        for (const r of payRes.rows) {
          csvContent += `"${r.employee_code}","${r.full_name}","${r.bank_name || "-"}","${r.bank_account || "-"}",${Number(r.net_pay).toFixed(2)},"เงินเดือน ${periodMonth}"\n`;
        }
        filename = `BANK_TRANSFER_${periodMonth}.csv`;
      } else if (exportType === "sso_110") {
        csvContent = "\uFEFFเลขบัตรประชาชน/ประกันสังคม,ชื่อ-สกุล,ค่าจ้างฐานคำนวณ,เงินสมทบลูกจ้าง(5%),เงินสมทบนายจ้าง(5%),รวมนำส่ง\n";
        for (const r of payRes.rows) {
          const sso = Number(r.social_security || 0);
          csvContent += `"${r.sso_number || r.tax_id || "-"}","${r.full_name}",${Number(r.base_salary).toFixed(2)},${sso.toFixed(2)},${sso.toFixed(2)},${(sso * 2).toFixed(2)}\n`;
        }
        filename = `SSO_1_10_${periodMonth}.csv`;
      } else if (exportType === "pnd1_tax") {
        csvContent = "\uFEFFเลขประจำตัวผู้เสียภาษี,ชื่อ-สกุล,เงินได้พึงประเมิน(มาตรา 40(1)),ภาษีหัก ณ ที่จ่าย ภ.ง.ด.1\n";
        for (const r of payRes.rows) {
          const gross = Number(r.base_salary) + Number(r.ot_pay) + Number(r.bonus) + Number(r.allowance);
          csvContent += `"${r.tax_id || "-"}","${r.full_name}",${gross.toFixed(2)},${Number(r.tax_withheld).toFixed(2)}\n`;
        }
        filename = `PND1_${periodMonth}.csv`;
      }

      return NextResponse.json({ success: true, filename, csvContent, count: payRes.rows.length });
    }

    return NextResponse.json({ error: "Unknown enterprise action" }, { status: 400 });
  } catch (err) {
    console.error("Enterprise API error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในระบบ Enterprise HR" },
      { status: 500 }
    );
  }
}
