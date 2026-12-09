import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { action, payload } = body;

    // Invalidate bootstrap static cache whenever HR updates configuration
    (globalThis as unknown as { __bootstrapStaticCache?: undefined }).__bootstrapStaticCache = undefined;

    switch (action) {
      case "update_employee_rbac": {
        const { actorRole, targetEmployeeId, role, hrLevel, adminPermissions } = payload;
        if (actorRole !== "admin") {
          return NextResponse.json(
            { ok: false, error: "อนุญาตเฉพาะผู้ดูแลระบบ (Admin) ในการกำหนดสิทธิ์หลังบ้าน" },
            { status: 403 }
          );
        }
        const safeRole = ["employee", "supervisor", "manager", "hr", "admin"].includes(String(role))
          ? String(role)
          : "employee";
        const safeHrLevel = ["officer", "supervisor", "manager"].includes(String(hrLevel))
          ? String(hrLevel)
          : "officer";
        const safePerms =
          adminPermissions && typeof adminPermissions === "object" ? adminPermissions : {};

        // กฎเหล็ก: แผนกอื่น (supervisor / manager / employee) ห้ามมีสิทธิ์เพิ่มพนักงานใหม่
        if (safeRole !== "hr" && safeRole !== "admin") {
          delete (safePerms as Record<string, unknown>).employees_create_edit;
          delete (safePerms as Record<string, unknown>).employees_view_salary;
        }

        const res = await query(
          `UPDATE employees
           SET role = $1, hr_level = $2, admin_permissions = $3::jsonb
           WHERE id = $4
           RETURNING id, emp_code, full_name, role, hr_level, admin_permissions`,
          [safeRole, safeHrLevel, JSON.stringify(safePerms), Number(targetEmployeeId)]
        );
        return NextResponse.json({ ok: true, employee: res.rows[0] });
      }

      case "upsert_employee": {
        if (payload?.actorRole && payload.actorRole !== "hr" && payload.actorRole !== "admin") {
          return NextResponse.json(
            { ok: false, error: "การเพิ่มและแก้ไขทะเบียนพนักงานสงวนสิทธิ์เฉพาะฝ่าย HR และ Admin เท่านั้น" },
            { status: 403 }
          );
        }
        await query(
          `ALTER TABLE employees ADD COLUMN IF NOT EXISTS custom_approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb`
        );
        const {
          id,
          empCode,
          fullName,
          nickname,
          email,
          phone = "",
          role,
          hrLevel,
          companyId,
          departmentId,
          position,
          hireDate,
          baseSalary,
          hourlyRate,
          payCycle,
          employmentStatus,
          managerId,
          probationDays,
          probationEndDate,
          probationStatus,
          positionAllowance,
          shiftId,
          verificationMode,
          devicePolicy,
          annualLeaveQuota,
          sickLeaveQuota,
          personalLeaveQuota,
          accumulatedHolidayQuota,
          specialLeaveQuota,
          nationalId,
          birthDate,
          gender,
          address,
          emergencyContactName,
          emergencyContactPhone,
          workLocationName,
          weeklyOffDays,
          attendanceChannel,
          bankName,
          bankAccountNo,
          ssoNumber,
          taxAllowanceAmount,
          skills,
          education,
          pinCode,
          attachmentNotes,
          profilePhotoUrl,
          attachmentsJson,
          customApprovalChain,
          incrementCodeSeq = false,
          resetDevice = false,
        } = payload;

        if (id) {
          const res = await query(
            `UPDATE employees SET
              emp_code = COALESCE($1, emp_code),
              full_name = COALESCE($2, full_name),
              email = COALESCE($3, email),
              phone = COALESCE($4, phone),
              role = COALESCE($5, role),
              department_id = COALESCE($6, department_id),
              position = COALESCE($7, position),
              hire_date = COALESCE($8, hire_date),
              base_salary = COALESCE($9, base_salary),
              hourly_rate = COALESCE($10, hourly_rate),
              shift_id = COALESCE($11, shift_id),
              verification_mode = COALESCE($12, verification_mode),
              device_policy = COALESCE($13, device_policy),
              annual_leave_quota = COALESCE($14, annual_leave_quota),
              sick_leave_quota = COALESCE($15, sick_leave_quota),
              personal_leave_quota = COALESCE($16, personal_leave_quota),
              accumulated_holiday_quota = COALESCE($17, accumulated_holiday_quota),
              special_leave_quota = COALESCE($18, special_leave_quota),
              registered_device_id = CASE WHEN $19::boolean THEN NULL ELSE registered_device_id END,
              registered_device_name = CASE WHEN $19::boolean THEN NULL ELSE registered_device_name END,
              pay_cycle = COALESCE($21, pay_cycle),
              employment_status = COALESCE($22, employment_status),
              manager_id = CASE WHEN $49::boolean THEN $23::integer ELSE manager_id END,
              probation_status = COALESCE($24, probation_status),
              probation_end_date = COALESCE($25, probation_end_date),
              position_allowance = COALESCE($26, position_allowance),
              national_id = COALESCE($27, national_id),
              birth_date = COALESCE($28, birth_date),
              gender = COALESCE($29, gender),
              address = COALESCE($30, address),
              emergency_contact_name = COALESCE($31, emergency_contact_name),
              emergency_contact_phone = COALESCE($32, emergency_contact_phone),
              work_location_name = COALESCE($33, work_location_name),
              weekly_off_days = COALESCE($34, weekly_off_days),
              attendance_channel = COALESCE($35, attendance_channel),
              bank_name = COALESCE($36, bank_name),
              bank_account_no = COALESCE($37, bank_account_no),
              sso_number = COALESCE($38, sso_number),
              tax_allowance_amount = COALESCE($39, tax_allowance_amount),
              skills = COALESCE($40, skills),
              education = COALESCE($41, education),
              pin_code = COALESCE($42, pin_code),
              attachment_notes = COALESCE($43, attachment_notes),
              profile_photo_url = COALESCE($44, profile_photo_url),
              attachments_json = attachments_json || COALESCE($45::jsonb, '{}'::jsonb),
              company_id = COALESCE($46, company_id),
              nickname = COALESCE($47, nickname),
              custom_approval_chain = COALESCE($48::jsonb, custom_approval_chain),
              hr_level = COALESCE($50, hr_level)
             WHERE id = $20 RETURNING *`,
            [
              empCode ?? null,
              fullName ?? null,
              email ?? null,
              phone || null,
              role ?? null,
              departmentId ? Number(departmentId) : null,
              position ?? null,
              hireDate || null,
              baseSalary !== undefined && baseSalary !== "" ? Number(baseSalary) : null,
              hourlyRate !== undefined && hourlyRate !== "" ? Number(hourlyRate) : null,
              shiftId ? Number(shiftId) : null,
              verificationMode ?? null,
              devicePolicy ?? null,
              annualLeaveQuota !== undefined ? Number(annualLeaveQuota) : null,
              sickLeaveQuota !== undefined ? Number(sickLeaveQuota) : null,
              personalLeaveQuota !== undefined ? Number(personalLeaveQuota) : null,
              accumulatedHolidayQuota !== undefined ? Number(accumulatedHolidayQuota) : null,
              specialLeaveQuota !== undefined ? Number(specialLeaveQuota) : null,
              Boolean(resetDevice),
              Number(id),
              payCycle ?? null,
              employmentStatus ?? null,
              managerId ? Number(managerId) : null,
              probationStatus ?? null,
              probationEndDate || null,
              positionAllowance !== undefined && positionAllowance !== "" ? Number(positionAllowance) : null,
              nationalId ?? null,
              birthDate || null,
              gender ?? null,
              address ?? null,
              emergencyContactName ?? null,
              emergencyContactPhone ?? null,
              workLocationName ?? null,
              weeklyOffDays ?? null,
              attendanceChannel ?? null,
              bankName ?? null,
              bankAccountNo ?? null,
              ssoNumber ?? null,
              taxAllowanceAmount !== undefined && taxAllowanceAmount !== "" ? Number(taxAllowanceAmount) : null,
              skills ?? null,
              education ?? null,
              pinCode || null,
              attachmentNotes ?? null,
              profilePhotoUrl ?? null,
              attachmentsJson ? JSON.stringify(attachmentsJson) : null,
              companyId ? Number(companyId) : null,
              nickname ?? null,
              customApprovalChain !== undefined ? JSON.stringify(customApprovalChain) : null,
              managerId !== undefined,
              hrLevel ?? null,
            ]
          );
          if (body.allowFingerprint !== undefined && res.rows[0]?.id) {
            await query(`UPDATE employees SET allow_fingerprint = $1 WHERE id = $2`, [
              Boolean(body.allowFingerprint),
              res.rows[0].id,
            ]);
            res.rows[0].allow_fingerprint = Boolean(body.allowFingerprint);
          }
          return NextResponse.json({ ok: true, employee: res.rows[0] });
        } else {
          const colors = ["#6366f1", "#ec4899", "#f59e0b", "#10b981", "#06b6d4", "#8b5cf6"];
          const color = colors[Math.floor(Math.random() * colors.length)];
          const effectiveHireDate = hireDate || new Date().toISOString().slice(0, 10);
          const defaultProbEnd =
            probationEndDate ||
            new Date(new Date(effectiveHireDate).getTime() + Number(probationDays || 119) * 86400000)
              .toISOString()
              .slice(0, 10);

          let resolvedShiftId = shiftId ? Number(shiftId) : null;
          if (!resolvedShiftId && departmentId) {
            const deptRes = await query(`SELECT default_shift_id FROM departments WHERE id = $1`, [
              Number(departmentId),
            ]);
            resolvedShiftId = deptRes.rows[0]?.default_shift_id || 1;
          }

          let resolvedCompanyId = companyId ? Number(companyId) : null;
          if (!resolvedCompanyId && departmentId) {
            const deptCompRes = await query(`SELECT company_id FROM departments WHERE id = $1`, [
              Number(departmentId),
            ]);
            resolvedCompanyId = deptCompRes.rows[0]?.company_id || 1;
          }
          if (!resolvedCompanyId) {
            resolvedCompanyId = 1;
          }

          const res = await query(
            `INSERT INTO employees (
              emp_code, full_name, nickname, email, phone, role, company_id, department_id, position, hire_date,
              base_salary, hourly_rate, pay_cycle, employment_status, manager_id,
              probation_days, probation_end_date, probation_status, position_allowance,
              shift_id, verification_mode, device_policy,
              annual_leave_quota, sick_leave_quota, personal_leave_quota,
              accumulated_holiday_quota, special_leave_quota, avatar_color,
              national_id, birth_date, gender, address, emergency_contact_name, emergency_contact_phone,
              work_location_name, weekly_off_days, attendance_channel, bank_name, bank_account_no,
              sso_number, tax_allowance_amount, skills, education, pin_code, attachment_notes,
              profile_photo_url, attachments_json, custom_approval_chain, hr_level
            ) VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,
              $27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,$46,$47::jsonb,$48::jsonb,$49
            )
            RETURNING *`,
            [
              empCode,
              fullName,
              nickname || "",
              email,
              phone || "",
              role || "employee",
              resolvedCompanyId,
              departmentId ? Number(departmentId) : null,
              position || "",
              effectiveHireDate,
              Number(baseSalary || 25000),
              Number(hourlyRate || 150),
              payCycle || "monthly",
              employmentStatus || "active",
              managerId ? Number(managerId) : null,
              Number(probationDays || 119),
              defaultProbEnd,
              (employmentStatus || "active") === "probation" ? "in_probation" : probationStatus || "passed",
              Number(positionAllowance || 0),
              resolvedShiftId,
              verificationMode || "inherit",
              devicePolicy || "inherit",
              Number(annualLeaveQuota ?? 10),
              Number(sickLeaveQuota ?? 30),
              Number(personalLeaveQuota ?? 6),
              Number(accumulatedHolidayQuota ?? 3),
              Number(specialLeaveQuota ?? 2),
              color,
              nationalId || "",
              birthDate || null,
              gender || "",
              address || "",
              emergencyContactName || "",
              emergencyContactPhone || "",
              workLocationName || "สำนักงานใหญ่ อโศก (HQ)",
              weeklyOffDays || "เสาร์-อาทิตย์",
              attendanceChannel || "mobile_gps",
              bankName || "",
              bankAccountNo || "",
              ssoNumber || "",
              Number(taxAllowanceAmount ?? 60000),
              skills || "",
              education || "",
              pinCode || "123456",
              attachmentNotes || "",
              profilePhotoUrl || "",
              JSON.stringify(attachmentsJson || {}),
              JSON.stringify(Array.isArray(customApprovalChain) ? customApprovalChain : []),
              hrLevel || "officer",
            ]
          );
          if (incrementCodeSeq) {
            await query(`UPDATE emp_code_config SET next_seq = next_seq + 1, updated_at = NOW() WHERE id = 1`);
          }
          if (body.allowFingerprint !== undefined && res.rows[0]?.id) {
            await query(`UPDATE employees SET allow_fingerprint = $1 WHERE id = $2`, [
              Boolean(body.allowFingerprint),
              res.rows[0].id,
            ]);
            res.rows[0].allow_fingerprint = Boolean(body.allowFingerprint);
          }
          return NextResponse.json({ ok: true, employee: res.rows[0] });
        }
      }

      case "update_employee_approval_chain": {
        await query(
          `ALTER TABLE employees ADD COLUMN IF NOT EXISTS custom_approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb`
        );
        const { employeeId, managerId, customApprovalChain = [] } = payload;
        if (!employeeId) {
          return NextResponse.json({ ok: false, error: "กรุณาระบุพนักงาน" }, { status: 400 });
        }
        const res = await query(
          `UPDATE employees
           SET manager_id = $1,
               custom_approval_chain = $2::jsonb
           WHERE id = $3
           RETURNING *`,
          [
            managerId ? Number(managerId) : null,
            JSON.stringify(Array.isArray(customApprovalChain) ? customApprovalChain : []),
            Number(employeeId),
          ]
        );
        return NextResponse.json({ ok: true, employee: res.rows[0] });
      }

      case "assign_shift": {
        const { targetType = "employee", employeeId, departmentId, shiftId } = payload;
        if (!shiftId) {
          return NextResponse.json({ ok: false, error: "กรุณาเลือกกะการทำงาน" }, { status: 400 });
        }
        const sid = Number(shiftId);
        if (targetType === "all") {
          await query(`UPDATE employees SET shift_id = $1`, [sid]);
          await query(`UPDATE departments SET default_shift_id = $1`, [sid]);
        } else if (targetType === "department") {
          if (!departmentId) {
            return NextResponse.json({ ok: false, error: "กรุณาเลือกแผนก" }, { status: 400 });
          }
          await query(`UPDATE employees SET shift_id = $1 WHERE department_id = $2`, [sid, Number(departmentId)]);
          await query(`UPDATE departments SET default_shift_id = $1 WHERE id = $2`, [sid, Number(departmentId)]);
        } else {
          if (!employeeId) {
            return NextResponse.json({ ok: false, error: "กรุณาเลือกพนักงาน" }, { status: 400 });
          }
          await query(`UPDATE employees SET shift_id = $1 WHERE id = $2`, [sid, Number(employeeId)]);
        }
        return NextResponse.json({ ok: true });
      }

      case "upsert_department": {
        const {
          id,
          name,
          code,
          parentId = null,
          subCode = "",
          defaultShiftId,
          verificationMode = "both",
          devicePolicy = "strict",
        } = payload;
        if (id) {
          const res = await query(
            `UPDATE departments SET name=$1, code=$2, parent_id=$3, sub_code=$4, default_shift_id=$5, verification_mode=$6, device_policy=$7 WHERE id=$8 RETURNING *`,
            [
              name,
              code,
              parentId ? Number(parentId) : null,
              subCode,
              defaultShiftId ? Number(defaultShiftId) : null,
              verificationMode,
              devicePolicy,
              Number(id),
            ]
          );
          return NextResponse.json({ ok: true, department: res.rows[0] });
        }
        const res = await query(
          `INSERT INTO departments (name, code, parent_id, sub_code, default_shift_id, verification_mode, device_policy) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [
            name,
            code,
            parentId ? Number(parentId) : null,
            subCode,
            defaultShiftId ? Number(defaultShiftId) : null,
            verificationMode,
            devicePolicy,
          ]
        );
        return NextResponse.json({ ok: true, department: res.rows[0] });
      }

      case "upsert_emp_code_config": {
        const { pattern, seqDigits = 4, nextSeq = 1 } = payload;
        const res = await query(
          `INSERT INTO emp_code_config (id, pattern, seq_digits, next_seq, updated_at)
           VALUES (1, $1, $2, $3, NOW())
           ON CONFLICT (id) DO UPDATE SET pattern=$1, seq_digits=$2, next_seq=$3, updated_at=NOW()
           RETURNING *`,
          [pattern, Number(seqDigits), Number(nextSeq)]
        );
        return NextResponse.json({ ok: true, empCodeConfig: res.rows[0] });
      }

      case "update_my_contact": {
        const { employeeId, nickname, phone = "", address = "", emergencyContactName = "", emergencyContactPhone = "" } = payload;
        if (!employeeId) {
          return NextResponse.json({ ok: false, error: "Missing employeeId" }, { status: 400 });
        }
        const res = await query(
          `UPDATE employees
           SET phone = $1, address = $2, emergency_contact_name = $3, emergency_contact_phone = $4,
               nickname = COALESCE($6, nickname)
           WHERE id = $5 RETURNING *`,
          [phone, address, emergencyContactName, emergencyContactPhone, Number(employeeId), nickname ?? null]
        );
        return NextResponse.json({ ok: true, employee: res.rows[0] });
      }

      case "upsert_shift": {
        const {
          id,
          name,
          code,
          shiftType = "morning",
          startTime = "08:30",
          endTime = "17:30",
          graceMinutes = 15,
          earlyLeaveAlertMinutes = 15,
          shiftAllowance = 0,
          isNoShift = false,
          breakMode = "fixed",
          breakStartTime = "12:00",
          breakEndTime = "13:00",
          breakMinutes = 60,
          allowMultipleSessions = true,
          workPeriods = "08:30-12:00, 13:00-17:30",
        } = payload;
        if (id) {
          const res = await query(
            `UPDATE shifts SET name=$1, code=$2, shift_type=$3, start_time=$4, end_time=$5, grace_minutes=$6, early_leave_alert_minutes=$7, shift_allowance=$8, is_no_shift=$9, break_mode=$10, break_start_time=$11, break_end_time=$12, break_minutes=$13, allow_multiple_sessions=$14, work_periods=$15 WHERE id=$16 RETURNING *`,
            [
              name,
              code,
              shiftType,
              startTime,
              endTime,
              Number(graceMinutes),
              Number(earlyLeaveAlertMinutes),
              Number(shiftAllowance),
              Boolean(isNoShift),
              breakMode,
              breakStartTime,
              breakEndTime,
              Number(breakMinutes),
              Boolean(allowMultipleSessions),
              workPeriods,
              Number(id),
            ]
          );
          return NextResponse.json({ ok: true, shift: res.rows[0] });
        }
        const res = await query(
          `INSERT INTO shifts (name, code, shift_type, start_time, end_time, grace_minutes, early_leave_alert_minutes, shift_allowance, is_no_shift, break_mode, break_start_time, break_end_time, break_minutes, allow_multiple_sessions, work_periods)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
           ON CONFLICT (code) DO UPDATE SET
             name=$1, shift_type=$3, start_time=$4, end_time=$5, grace_minutes=$6, early_leave_alert_minutes=$7,
             shift_allowance=$8, is_no_shift=$9, break_mode=$10, break_start_time=$11, break_end_time=$12,
             break_minutes=$13, allow_multiple_sessions=$14, work_periods=$15
           RETURNING *`,
          [
            name,
            code,
            shiftType,
            startTime,
            endTime,
            Number(graceMinutes),
            Number(earlyLeaveAlertMinutes),
            Number(shiftAllowance),
            Boolean(isNoShift),
            breakMode,
            breakStartTime,
            breakEndTime,
            Number(breakMinutes),
            Boolean(allowMultipleSessions),
            workPeriods,
          ]
        );
        return NextResponse.json({ ok: true, shift: res.rows[0] });
      }

      case "upsert_location": {
        const {
          id,
          name,
          address = "",
          latitude,
          longitude,
          radiusMeters = 200,
          channelType = "gps",
          isActive = true,
        } = payload;
        if (id) {
          const res = await query(
            `UPDATE geofence_locations
             SET name=$1, address=$2, latitude=$3, longitude=$4, radius_meters=$5, channel_type=$6, is_active=$7
             WHERE id=$8 RETURNING *`,
            [
              name,
              address,
              Number(latitude),
              Number(longitude),
              Number(radiusMeters),
              channelType,
              Boolean(isActive),
              Number(id),
            ]
          );
          return NextResponse.json({ ok: true, location: res.rows[0] });
        }
        const res = await query(
          `INSERT INTO geofence_locations (name, address, latitude, longitude, radius_meters, channel_type, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [
            name,
            address,
            Number(latitude),
            Number(longitude),
            Number(radiusMeters),
            channelType,
            Boolean(isActive),
          ]
        );
        return NextResponse.json({ ok: true, location: res.rows[0] });
      }

      case "delete_geofence_location": {
        const locId = Number(payload.id);
        await query(`DELETE FROM employee_locations WHERE location_id = $1`, [locId]);
        await query(`DELETE FROM geofence_locations WHERE id = $1`, [locId]);
        return NextResponse.json({ ok: true });
      }

      case "assign_location": {
        const {
          targetType,
          employeeId = null,
          employeeIds = [],
          departmentId = null,
          departmentIds = [],
          locationId,
          locationIds = [],
          assignAllEmployees = false,
          assignAllDepartments = false,
        } = payload;

        const targetLocIds: number[] =
          Array.isArray(locationIds) && locationIds.length > 0
            ? locationIds.map((v: unknown) => Number(v)).filter(Boolean)
            : locationId
            ? [Number(locationId)]
            : [];

        if (targetLocIds.length === 0) {
          return NextResponse.json({ ok: false, error: "กรุณาเลือกจุดพิกัดลงเวลาอย่างน้อย 1 จุด" }, { status: 400 });
        }

        let targetEmpIds: number[] =
          Array.isArray(employeeIds) && employeeIds.length > 0
            ? employeeIds.map((v: unknown) => Number(v)).filter(Boolean)
            : employeeId
            ? [Number(employeeId)]
            : [];

        let targetDeptIds: number[] =
          Array.isArray(departmentIds) && departmentIds.length > 0
            ? departmentIds.map((v: unknown) => Number(v)).filter(Boolean)
            : departmentId
            ? [Number(departmentId)]
            : [];

        if (assignAllEmployees) {
          const allEmps = await query(`SELECT id FROM employees WHERE status = 'active'`);
          targetEmpIds = allEmps.rows.map((r) => Number(r.id));
        }

        if (assignAllDepartments) {
          const allDepts = await query(`SELECT id FROM departments`);
          targetDeptIds = allDepts.rows.map((r) => Number(r.id));
        }

        let insertedCount = 0;

        for (const locId of targetLocIds) {
          if (targetType === "employee" || targetEmpIds.length > 0) {
            for (const empId of targetEmpIds) {
              const exists = await query(
                `SELECT 1 FROM employee_locations WHERE employee_id = $1 AND location_id = $2 LIMIT 1`,
                [empId, locId]
              );
              if (exists.rows.length === 0) {
                await query(
                  `INSERT INTO employee_locations (employee_id, department_id, location_id) VALUES ($1, NULL, $2)`,
                  [empId, locId]
                );
                insertedCount += 1;
              }
            }
          }

          if (targetType === "department" || targetDeptIds.length > 0) {
            for (const deptId of targetDeptIds) {
              const exists = await query(
                `SELECT 1 FROM employee_locations WHERE employee_id IS NULL AND department_id = $1 AND location_id = $2 LIMIT 1`,
                [deptId, locId]
              );
              if (exists.rows.length === 0) {
                await query(
                  `INSERT INTO employee_locations (employee_id, department_id, location_id) VALUES (NULL, $1, $2)`,
                  [deptId, locId]
                );
                insertedCount += 1;
              }
            }
          }
        }

        return NextResponse.json({ ok: true, insertedCount });
      }

      case "remove_location": {
        await query(`DELETE FROM employee_locations WHERE id = $1`, [Number(payload.id)]);
        return NextResponse.json({ ok: true });
      }

      case "clear_location_assignments": {
        await query(`DELETE FROM employee_locations WHERE location_id = $1`, [Number(payload.locationId)]);
        return NextResponse.json({ ok: true });
      }

      case "upsert_holiday": {
        const { holidayDate, name, holidayType = "company", employeeId = null, isPaid = true } = payload;
        const res = await query(
          `INSERT INTO holidays (holiday_date, name, holiday_type, employee_id, is_paid) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [holidayDate, name, holidayType, employeeId ? Number(employeeId) : null, Boolean(isPaid)]
        );
        return NextResponse.json({ ok: true, holiday: res.rows[0] });
      }

      case "delete_holiday": {
        await query(`DELETE FROM holidays WHERE id = $1`, [Number(payload.id)]);
        return NextResponse.json({ ok: true });
      }

      case "upsert_leave_type": {
        const { code, name, unit = "day", defaultQuota = 6, isPaid = true, color = "#6366f1" } = payload;
        const res = await query(
          `INSERT INTO leave_types (code, name, unit, default_quota, is_paid, color)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (code) DO UPDATE SET name=$2, unit=$3, default_quota=$4, is_paid=$5, color=$6
           RETURNING *`,
          [code, name, unit, Number(defaultQuota), Boolean(isPaid), color]
        );
        return NextResponse.json({ ok: true, leaveType: res.rows[0] });
      }

      case "bulk_device_policy": {
        const { devicePolicy = "any" } = payload;
        await query(`UPDATE departments SET device_policy = $1`, [devicePolicy]);
        await query(`UPDATE employees SET device_policy = $1`, [devicePolicy]);
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error) {
    console.error("HR API error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "HR operation failed" },
      { status: 500 }
    );
  }
}