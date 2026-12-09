import { NextRequest, NextResponse, after } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { haversineDistanceMeters } from "@/lib/utils";
import { sendPushToEmployees, sendPushToRoles } from "@/lib/push";
import { getBangkokNowParts, isAfterShiftEnd, parseOffDayIndices } from "@/lib/work-schedule";

let warningCandidatesTableReady = false;

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const photoId = req.nextUrl.searchParams.get("photoId");
    if (photoId) {
      const res = await query(
        `SELECT id, photo_data_url FROM attendance_logs WHERE id = $1`,
        [Number(photoId)]
      );
      return NextResponse.json({
        ok: true,
        id: Number(photoId),
        photo_data_url: res.rows[0]?.photo_data_url || null,
      });
    }
    const employeeId = req.nextUrl.searchParams.get("employeeId");
    const companyId = req.nextUrl.searchParams.get("companyId");
    const sql = employeeId
      ? `SELECT al.*, e.full_name AS employee_name, e.emp_code, e.avatar_color,
                c.name AS company_name, COALESCE(NULLIF(al.branch_name, ''), c.branch_name) AS branch_name
         FROM attendance_logs al
         JOIN employees e ON al.employee_id = e.id
         LEFT JOIN companies c ON COALESCE(al.company_id, e.company_id) = c.id
         WHERE al.employee_id = $1
         ORDER BY al.timestamp DESC LIMIT 100`
      : companyId
      ? `SELECT al.*, e.full_name AS employee_name, e.emp_code, e.avatar_color,
                c.name AS company_name, COALESCE(NULLIF(al.branch_name, ''), c.branch_name) AS branch_name
         FROM attendance_logs al
         JOIN employees e ON al.employee_id = e.id
         LEFT JOIN companies c ON COALESCE(al.company_id, e.company_id) = c.id
         WHERE COALESCE(al.company_id, e.company_id) = $1
         ORDER BY al.timestamp DESC LIMIT 150`
      : `SELECT al.*, e.full_name AS employee_name, e.emp_code, e.avatar_color,
                c.name AS company_name, COALESCE(NULLIF(al.branch_name, ''), c.branch_name) AS branch_name
         FROM attendance_logs al
         JOIN employees e ON al.employee_id = e.id
         LEFT JOIN companies c ON COALESCE(al.company_id, e.company_id) = c.id
         ORDER BY al.timestamp DESC LIMIT 150`;
    const params = employeeId ? [Number(employeeId)] : companyId ? [Number(companyId)] : [];
    const res = await query(sql, params);
    return NextResponse.json({ ok: true, logs: res.rows });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to fetch attendance" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const {
      employeeId,
      companyId,
      sessionLabel = "เช้า",
      actionType = "check_in",
      latitude,
      longitude,
      photoDataUrl,
      photoHash,
      deviceId,
      deviceName = "Unknown Device",
      notes = "",
      idempotencyKey,
    } = body;

    if (!employeeId) {
      return NextResponse.json({ ok: false, error: "กรุณาระบุรหัสพนักงาน" }, { status: 400 });
    }

    const result = await withTransaction(async (client) => {
      if (!warningCandidatesTableReady) {
        await client.query(`
          CREATE TABLE IF NOT EXISTS warning_candidates (
            id SERIAL PRIMARY KEY,
            employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
            rule_id INTEGER,
            violation_type VARCHAR(40) NOT NULL,
            violation_summary TEXT NOT NULL,
            details_json JSONB DEFAULT '{}'::jsonb,
            status VARCHAR(30) DEFAULT 'pending_hr',
            reviewed_by VARCHAR(150) DEFAULT '',
            created_at TIMESTAMPTZ DEFAULT NOW()
          )
        `);
        warningCandidatesTableReady = true;
      }

      if (idempotencyKey) {
        const dupKey = await client.query(
          `SELECT * FROM attendance_logs WHERE idempotency_key = $1`,
          [idempotencyKey]
        );
        if (dupKey.rows.length > 0) {
          return { duplicateRequest: true, log: dupKey.rows[0] };
        }
      }

      const empRes = await client.query(
        `SELECT e.*, d.verification_mode AS dept_verification_mode, d.device_policy AS dept_device_policy,
                d.company_id AS dept_company_id,
                c.default_weekly_off_days AS company_default_off_days,
                s.start_time AS shift_start, s.end_time AS shift_end,
                s.grace_minutes AS shift_grace, s.early_leave_alert_minutes AS shift_early_alert,
                s.is_no_shift AS shift_is_no_shift, s.break_mode AS shift_break_mode,
                s.break_start_time AS shift_break_start, s.break_end_time AS shift_break_end,
                s.break_minutes AS shift_break_minutes
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         LEFT JOIN companies c ON COALESCE(e.company_id, d.company_id) = c.id
         LEFT JOIN shifts s ON e.shift_id = s.id
         WHERE e.id = $1 FOR UPDATE OF e`,
        [Number(employeeId)]
      );

      if (empRes.rows.length === 0) {
        throw new Error("ไม่พบข้อมูลพนักงาน");
      }
      const emp = empRes.rows[0];

      const todayIso = new Date().toISOString().slice(0, 10);
      const resignEff = emp.resign_effective_date
        ? new Date(emp.resign_effective_date).toISOString().slice(0, 10)
        : null;

      if (
        emp.status === "resigned" ||
        emp.employment_status === "resigned" ||
        (resignEff && resignEff < todayIso)
      ) {
        if (emp.status !== "resigned" || emp.employment_status !== "resigned") {
          await client.query(
            `UPDATE employees
             SET status = 'resigned', employment_status = 'resigned', resigned_at = COALESCE(resigned_at, NOW())
             WHERE id = $1`,
            [emp.id]
          );
        }
        return {
          errorStatus: 403,
          error: "บัญชีพนักงานนี้ลาออก / พ้นสภาพแล้ว ไม่สามารถลงเวลาได้",
        };
      }

      // ตรวจสอบวันหยุดประจำสัปดาห์ / วันหยุดบริษัท และเวลาเลิกงานตามกะ (เวลาประเทศไทย)
      const bkk = getBangkokNowParts();
      const otRes = await client.query(
        `SELECT id FROM overtime_requests
         WHERE ot_date = $1::date
           AND status IN ('approved', 'assigned')
           AND employee_id = $2
         LIMIT 1`,
        [bkk.dateStr, emp.id]
      );
      const hasAssignedOtToday = otRes.rows.length > 0;

      if (!hasAssignedOtToday) {
        const holRes = await client.query(
          `SELECT name FROM holidays
           WHERE holiday_date = $1::date AND (employee_id IS NULL OR employee_id = $2)
           LIMIT 1`,
          [bkk.dateStr, emp.id]
        );
        const offIndices = parseOffDayIndices(
          emp.weekly_off_days || emp.company_default_off_days || "เสาร์-อาทิตย์"
        );
        const isWeeklyOff = offIndices.includes(bkk.dayOfWeek);
        if (holRes.rows.length > 0 || isWeeklyOff) {
          return {
            errorStatus: 403,
            error: holRes.rows.length > 0
              ? `วันนี้เป็นวันหยุด (${holRes.rows[0].name}) ระบบปิดการลงเวลาพักผ่อน`
              : `วันนี้เป็นวันหยุดประจำสัปดาห์ (${emp.weekly_off_days || emp.company_default_off_days || "เสาร์-อาทิตย์"}) ระบบปิดการลงเวลาพักผ่อน`,
          };
        }

        const afterEnd = isAfterShiftEnd(
          bkk.minutes,
          emp.shift_start,
          emp.shift_end,
          Boolean(emp.shift_is_no_shift)
        );
        if (afterEnd && actionType === "check_in") {
          return {
            errorStatus: 403,
            error: `หมดเวลาลงเวลาเข้างานของกะ (${emp.shift_start || "08:00"} - ${emp.shift_end || "17:00"}) แล้ว และ HR/Admin ยังไม่ได้ตั้งค่ากะหรือ OT ให้คุณวันนี้`,
          };
        }
      }

      const effectiveVerification =
        emp.verification_mode === "inherit"
          ? emp.dept_verification_mode || "both"
          : emp.verification_mode;
      const effectiveDevicePolicy =
        emp.device_policy === "inherit"
          ? emp.dept_device_policy || "strict"
          : emp.device_policy;

      const isWFH = sessionLabel === "WFH";
      const biometricVerified = Boolean(body.biometricVerified);
      const requireGps =
        !isWFH &&
        (effectiveVerification === "both" ||
          effectiveVerification === "gps" ||
          effectiveVerification === "biometric_gps" ||
          effectiveVerification === "photo_or_biometric_gps");
      const requireBiometricOnly =
        effectiveVerification === "biometric" || effectiveVerification === "biometric_gps";
      const allowEitherPhotoOrBiometric = effectiveVerification === "photo_or_biometric_gps";
      const canUseBiometric = emp.allow_fingerprint !== false;
      const requirePhoto =
        (effectiveVerification === "both" && !(biometricVerified && canUseBiometric)) ||
        (effectiveVerification === "photo" && !(biometricVerified && canUseBiometric)) ||
        (allowEitherPhotoOrBiometric && !biometricVerified);

      if (requireBiometricOnly && !biometricVerified) {
        return {
          errorStatus: 400,
          error: "HR กำหนดให้ยืนยันตัวตนด้วยลายนิ้วมือ / Face ID ก่อนลงเวลา",
        };
      }

      if (allowEitherPhotoOrBiometric && !biometricVerified && (!photoDataUrl || !photoHash)) {
        return {
          errorStatus: 400,
          error: "กรุณาถ่ายภาพหรือสแกนนิ้วมือ / Face ID เพื่อยืนยันตัวตนก่อนลงเวลา",
        };
      }

      if (requirePhoto) {
        if (!photoDataUrl || !photoHash) {
          return {
            errorStatus: 400,
            error: "ต้องถ่ายภาพสดจากกล้องพร้อมประทับเวลาและพิกัดก่อนลงเวลา",
          };
        }
        const dupPhoto = await client.query(
          `SELECT id, employee_id, timestamp FROM attendance_logs WHERE photo_hash = $1 LIMIT 1`,
          [photoHash]
        );
        if (dupPhoto.rows.length > 0) {
          return {
            errorStatus: 409,
            error: "ตรวจพบรูปถ่ายซ้ำในระบบ! ห้ามนำรูปเก่าจากเครื่องมาใช้ซ้ำ กรุณาถ่ายภาพใหม่",
          };
        }
      }

      let deviceMismatch = false;
      if (deviceId) {
        if (!emp.registered_device_id) {
          await client.query(
            `UPDATE employees SET registered_device_id = $1, registered_device_name = $2 WHERE id = $3`,
            [deviceId, deviceName, emp.id]
          );
        } else if (emp.registered_device_id !== deviceId) {
          deviceMismatch = true;
          if (effectiveDevicePolicy === "strict") {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type)
               VALUES (1, $1, $2, 'warning')`,
              [
                `แจ้งเตือนอุปกรณ์ไม่ตรงกัน (${emp.emp_code})`,
                `${emp.full_name} พยายามลงเวลาจากอุปกรณ์ใหม่ (${deviceName}) แต่ระบบตั้งค่า Strict Device Policy`,
              ]
            );
            return {
              errorStatus: 403,
              error: `อุปกรณ์ไม่ตรงกับเครื่องที่ลงทะเบียนไว้ (${emp.registered_device_name || "เครื่องหลัก"}) — HR กำหนดให้ใช้อุปกรณ์เดียวกันเท่านั้น`,
              deviceMismatch: true,
            };
          } else if (effectiveDevicePolicy === "warn") {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type)
               VALUES (1, $1, $2, 'warning')`,
              [
                `ลงเวลาจากอุปกรณ์อื่น (${emp.emp_code})`,
                `${emp.full_name} ลงเวลาด้วยอุปกรณ์ ${deviceName} (ต่างจากเครื่องที่ลงทะเบียน)`,
              ]
            );
          }
        }
      }

      let matchedLocationId: number | null = null;
      let matchedLocationName: string | null = isWFH ? "Work From Home" : null;
      let matchedDistance: number | null = null;

      if (requireGps) {
        if (typeof latitude !== "number" || typeof longitude !== "number") {
          return {
            errorStatus: 400,
            error: "ไม่พบพิกัด GPS กรุณาเปิดสิทธิ์การเข้าถึงตำแหน่งที่ตั้ง",
          };
        }

        const personalLocRes = await client.query(
          `SELECT DISTINCT g.*
           FROM geofence_locations g
           JOIN employee_locations el ON el.location_id = g.id
           WHERE g.is_active = TRUE
             AND el.employee_id = $1`,
          [emp.id]
        );

        let allowedLocations = personalLocRes.rows;

        if (allowedLocations.length === 0 && emp.department_id) {
          const deptLocRes = await client.query(
            `SELECT DISTINCT g.*
             FROM geofence_locations g
             JOIN employee_locations el ON el.location_id = g.id
             WHERE g.is_active = TRUE
               AND el.employee_id IS NULL
               AND el.department_id = $1`,
            [emp.department_id]
          );
          allowedLocations = deptLocRes.rows;
        }

        if (allowedLocations.length === 0) {
          return {
            errorStatus: 403,
            error: "บัญชีของคุณยังไม่ได้รับสิทธิ์จุดลงเวลา กรุณาติดต่อ Admin หรือ HR เพื่อกำหนดพิกัดจุดลงเวลา",
          };
        }

        let bestLoc = null;
        let bestDist = Infinity;
        let bestInsideLoc = null;
        let bestInsideDist = Infinity;

        for (const loc of allowedLocations) {
          const dist = haversineDistanceMeters(
            Number(latitude),
            Number(longitude),
            Number(loc.latitude),
            Number(loc.longitude)
          );
          if (dist < bestDist) {
            bestDist = dist;
            bestLoc = loc;
          }
          if (dist <= Number(loc.radius_meters) && dist < bestInsideDist) {
            bestInsideDist = dist;
            bestInsideLoc = loc;
          }
        }

        if (!bestInsideLoc) {
          const nearestInfo = bestLoc
            ? `${bestLoc.name} (ห่าง ${bestDist} ม. / กำหนดไม่เกิน ${bestLoc.radius_meters} ม.)`
            : "ไม่มีจุดลงเวลาที่ได้รับอนุญาต";
          return {
            errorStatus: 403,
            error: `อยู่นอกพื้นที่ที่ได้รับอนุญาต! จุดใกล้สุด: ${nearestInfo}`,
            distanceMeters: bestDist === Infinity ? null : bestDist,
          };
        }

        matchedLocationId = bestInsideLoc.id;
        matchedLocationName = bestInsideLoc.name;
        matchedDistance = bestInsideDist;
      }

      const now = new Date();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();

      if (actionType === "break_out" && emp.shift_break_start && emp.shift_break_mode !== "none") {
        const [bh, bm] = String(emp.shift_break_start).split(":").map(Number);
        const breakStartMins = bh * 60 + bm;
        if (nowMinutes < breakStartMins) {
          return {
            errorStatus: 403,
            error: `ยังไม่ถึงเวลาพักที่กำหนด (${emp.shift_break_start} - ${
              emp.shift_break_end || "13:00"
            }) ห้ามลงเวลาพักก่อนเวลาที่กำหนด`,
          };
        }
      }

      const todayLogsRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM attendance_logs WHERE employee_id = $1 AND work_date = CURRENT_DATE`,
        [emp.id]
      );
      const sessionNumber = Math.floor(todayLogsRes.rows[0].cnt / 2) + 1;

      let status =
        actionType === "break_out" || actionType === "break_in"
          ? "break"
          : isWFH
          ? "wfh"
          : sessionLabel === "วันหยุด"
          ? "holiday_work"
          : "on_time";
      let lateMinutes = 0;
      let earlyLeaveMinutes = 0;

      if (
        actionType === "check_in" &&
        emp.shift_start &&
        !emp.shift_is_no_shift &&
        sessionNumber === 1 &&
        !isWFH &&
        sessionLabel !== "วันหยุด"
      ) {
        const [sh, sm] = emp.shift_start.split(":").map(Number);
        const shiftStartMins = sh * 60 + sm;
        const grace = Number(emp.shift_grace || 15);
        if (nowMinutes > shiftStartMins + grace) {
          lateMinutes = nowMinutes - shiftStartMins;
          status = "late";
        }
      }

      if (
        actionType === "check_out" &&
        emp.shift_end &&
        !emp.shift_is_no_shift &&
        !isWFH &&
        sessionLabel !== "วันหยุด"
      ) {
        const [eh, em] = emp.shift_end.split(":").map(Number);
        const shiftEndMins = eh * 60 + em;
        const earlyThreshold = Number(emp.shift_early_alert || 15);
        if (shiftEndMins > 480 && nowMinutes < shiftEndMins - earlyThreshold) {
          earlyLeaveMinutes = shiftEndMins - nowMinutes;
          status = "early_leave";
          await client.query(
            `INSERT INTO notifications (employee_id, title, message, type)
             VALUES (1, $1, $2, 'warning')`,
            [
              `แจ้งเตือนเลิกงานก่อนเวลา (${emp.emp_code})`,
              `${emp.full_name} เช็คเอาท์ก่อนเวลา ${earlyLeaveMinutes} นาที`,
            ]
          );
        }
      }

      if (actionType === "break_in") {
        const lastBreakOutRes = await client.query(
          `SELECT timestamp FROM attendance_logs
           WHERE employee_id = $1 AND work_date = CURRENT_DATE AND action_type = 'break_out'
           ORDER BY timestamp DESC LIMIT 1`,
          [emp.id]
        );

        let breakDurationMins = 0;
        if (lastBreakOutRes.rows.length > 0) {
          const outTime = new Date(lastBreakOutRes.rows[0].timestamp).getTime();
          breakDurationMins = Math.max(0, Math.round((now.getTime() - outTime) / 60000));
        }

        let overEndMins = 0;
        if (emp.shift_break_end && emp.shift_break_mode !== "none") {
          const [beh, bem] = String(emp.shift_break_end).split(":").map(Number);
          const breakEndMins = beh * 60 + bem;
          if (nowMinutes > breakEndMins) {
            overEndMins = nowMinutes - breakEndMins;
          }
        }

        const breakRulesRes = await client.query(
          `SELECT * FROM warning_rules WHERE is_active = TRUE AND trigger_type = 'break_overtime'`
        );
        let ruleLimitMins = Number(emp.shift_break_minutes || 60);
        let matchedBreakRuleId: number | null = null;

        if (breakRulesRes.rows.length > 0) {
          const r = breakRulesRes.rows[0];
          const rHours = Number(r.max_break_hours || 0);
          const rMins = Number(r.max_break_minutes || 0);
          const totalRuleMins = rHours * 60 + rMins;
          if (totalRuleMins > 0) {
            ruleLimitMins = totalRuleMins;
          }
          matchedBreakRuleId = Number(r.id);
        }

        if (overEndMins > 0 || breakDurationMins > ruleLimitMins) {
          const summaryText = `${emp.full_name} (${emp.emp_code}) ใช้เวลาพัก ${breakDurationMins} นาที (กำหนดสูงสุด ${ruleLimitMins} นาที${
            overEndMins > 0 ? `, กลับเข้างานช้ากว่าเวลาพัก ${overEndMins} นาที` : ""
          })`;

          await client.query(
            `INSERT INTO warning_candidates (employee_id, rule_id, violation_type, violation_summary, status)
             VALUES ($1, $2, 'break_overtime', $3, 'pending_hr')`,
            [emp.id, matchedBreakRuleId, summaryText]
          );

          await client.query(
            `INSERT INTO notifications (employee_id, title, message, type)
             VALUES (1, $1, $2, 'warning')`,
            [
              `⚠️ พักเกินเวลาที่กำหนด (${emp.emp_code}) — ต้องการส่งใบเตือนหรือไม่?`,
              `${summaryText} • ตรวจสอบและตัดสินใจส่งใบเตือนในหน้า HR`,
            ]
          );
        }
      }

      if (status === "late") {
        const lateMonthRes = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM attendance_logs
           WHERE employee_id = $1 AND status = 'late'
             AND DATE_TRUNC('month', work_date) = DATE_TRUNC('month', CURRENT_DATE)`,
          [emp.id]
        );
        const currentLateCount = (lateMonthRes.rows[0]?.cnt || 0) + 1;
        const lateRulesRes = await client.query(
          `SELECT * FROM warning_rules WHERE is_active = TRUE AND trigger_type = 'late_count'`
        );
        for (const r of lateRulesRes.rows) {
          if (currentLateCount > Number(r.threshold_count)) {
            const summaryText = `${emp.full_name} (${emp.emp_code}) มาสายสะสมเดือนนี้ ${currentLateCount} ครั้ง (กำหนดไม่เกิน ${r.threshold_count} ครั้ง/เดือน)`;
            await client.query(
              `INSERT INTO warning_candidates (employee_id, rule_id, violation_type, violation_summary, status)
               VALUES ($1, $2, 'late_limit', $3, 'pending_hr')`,
              [emp.id, r.id, summaryText]
            );
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type)
               VALUES (1, $1, $2, 'warning')`,
              [
                `⚠️ มาสายเกินเกณฑ์เดือนนี้ (${emp.emp_code}) — ต้องการส่งใบเตือนหรือไม่?`,
                `${summaryText} • ตรวจสอบและตัดสินใจส่งใบเตือนในหน้า HR`,
              ]
            );
          }
        }
      }

      const targetCompanyId = companyId
        ? Number(companyId)
        : emp.company_id
        ? Number(emp.company_id)
        : emp.dept_company_id
        ? Number(emp.dept_company_id)
        : 1;
      let resolvedBranchName = "";
      if (targetCompanyId) {
        const compRes = await client.query(
          `SELECT name, branch_name FROM companies WHERE id = $1`,
          [targetCompanyId]
        );
        if (compRes.rows.length > 0) {
          resolvedBranchName = String(compRes.rows[0].branch_name || compRes.rows[0].name || "");
        }
      }

      const insertRes = await client.query(
        `INSERT INTO attendance_logs (
          employee_id, company_id, branch_name, work_date, session_number, session_label, action_type,
          timestamp, status, late_minutes, early_leave_minutes,
          latitude, longitude, location_id, location_name, distance_meters,
          photo_data_url, photo_hash, has_photo, device_id, device_name, device_mismatch,
          notes, idempotency_key
        ) VALUES (
          $1, $2, $3, CURRENT_DATE, $4, $5, $6,
          NOW(), $7, $8, $9,
          $10, $11, $12, $13, $14,
          $15, $16, $17, $18, $19, $20,
          $21, $22
        ) RETURNING *`,
        [
          emp.id,
          targetCompanyId,
          resolvedBranchName,
          sessionNumber,
          sessionLabel,
          actionType,
          status,
          lateMinutes,
          earlyLeaveMinutes,
          latitude ?? null,
          longitude ?? null,
          matchedLocationId,
          matchedLocationName,
          matchedDistance,
          photoDataUrl ?? null,
          photoHash ?? null,
          Boolean(photoDataUrl && String(photoDataUrl).length > 0),
          deviceId ?? null,
          deviceName,
          deviceMismatch,
          notes,
          idempotencyKey ?? null,
        ]
      );

      let resignationFinalized = false;
      if (actionType === "check_out" && resignEff && resignEff <= todayIso) {
        await client.query(
          `UPDATE employees
           SET status = 'resigned',
               employment_status = 'resigned',
               resigned_at = NOW()
           WHERE id = $1`,
          [emp.id]
        );
        await client.query(
          `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, new_data)
           VALUES ($1, 'employee', $2, 'RESIGNATION_FINALIZED', $3)`,
          [
            emp.full_name,
            String(emp.id),
            `ลงเวลาออกงานวันสุดท้าย (${resignEff}) เสร็จสิ้น — ปิดสิทธิ์การเข้าใช้งานและบันทึกสถานะลาออกแล้ว`,
          ]
        );
        await client.query(
          `INSERT INTO notifications (employee_id, title, message, type)
           VALUES (NULL, $1, $2, 'info')`,
          [
            `พนักงานลาออกมีผลสมบูรณ์ (${emp.emp_code})`,
            `${emp.full_name} ลงเวลาออกงานวันสุดท้าย (${resignEff}) เสร็จสิ้นแล้ว ระบบปิดสิทธิ์เข้าใช้งานและย้ายเข้าทะเบียนลาออกอัตโนมัติ`,
          ]
        );
        resignationFinalized = true;
      }

      return {
        ok: true,
        log: insertRes.rows[0],
        employeeName: emp.full_name,
        empCode: emp.emp_code,
        departmentId: emp.department_id,
        managerId: emp.manager_id,
        earlyLeaveMinutes,
        lateMinutes,
        deviceMismatch,
        matchedLocationName,
        matchedDistance,
        resignationFinalized,
      };
    });

    if ("errorStatus" in result && result.errorStatus) {
      return NextResponse.json(
        { ok: false, ...result },
        { status: result.errorStatus }
      );
    }

    if ("lateMinutes" in result) {
      const lateMins = Number(result.lateMinutes ?? 0);
      const earlyMins = Number(result.earlyLeaveMinutes ?? 0);
      if (lateMins > 0 || earlyMins > 0 || result.deviceMismatch) {
        const msg =
          earlyMins > 0
            ? `${result.employeeName} (${result.empCode}) ออกงานก่อนเวลา ${earlyMins} นาที`
            : lateMins > 0
            ? `${result.employeeName} (${result.empCode}) เข้างานสาย ${lateMins} นาที`
            : `${result.employeeName} (${result.empCode}) ลงเวลาจากอุปกรณ์อื่น`;
        after(async () => {
          await sendPushToRoles(["hr", "admin"], {
            title: "แจ้งเตือนการลงเวลา ⏰",
            body: msg,
            url: "/admin?tab=analytics",
          });
          // แจ้งเตือนหัวหน้างาน / ผู้จัดการแผนกของพนักงานด้วย
          const mgrRes = await query(
            `SELECT id FROM employees
             WHERE status != 'resigned'
               AND (id = $1 OR (department_id = $2 AND role IN ('supervisor', 'manager')))`,
            [result.managerId || 0, result.departmentId || 0]
          ).catch(() => ({ rows: [] }));
          const mgrIds = mgrRes.rows.map((r) => Number(r.id)).filter(Boolean);
          if (mgrIds.length > 0) {
            await sendPushToEmployees(mgrIds, {
              title: "แจ้งเตือนทีมงาน (มาสาย/ออกก่อน) ⏰",
              body: msg,
              url: "/admin?tab=analytics",
            });
          }
        });
      }
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Attendance POST error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { id, status, lateMinutes, earlyLeaveMinutes, notes, approvedBy } = body;
    if (!id) {
      return NextResponse.json({ ok: false, error: "Missing attendance id" }, { status: 400 });
    }
    const res = await query(
      `UPDATE attendance_logs
       SET status = COALESCE($1, status),
           late_minutes = COALESCE($2, late_minutes),
           early_leave_minutes = COALESCE($3, early_leave_minutes),
           notes = COALESCE($4, notes),
           approved_by = COALESCE($5, approved_by)
       WHERE id = $6
       RETURNING *`,
      [status, lateMinutes, earlyLeaveMinutes, notes, approvedBy, Number(id)]
    );
    return NextResponse.json({ ok: true, log: res.rows[0] });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to update log" },
      { status: 500 }
    );
  }
}