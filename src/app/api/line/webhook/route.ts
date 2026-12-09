import { NextRequest, NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { advanceApprovalChain } from "@/lib/approval";
import { sendPushToEmployee, sendPushToEmployees } from "@/lib/push";
import {
  buildLeaveApprovalFlex,
  getLineConfig,
  pushLineFlex,
  pushLineText,
  replyLineText,
  verifyLineSignature,
} from "@/lib/line";

const QUOTA_COLUMN_MAP: Record<string, string> = {
  ANNUAL: "annual_leave_quota",
  SICK: "sick_leave_quota",
  PERSONAL: "personal_leave_quota",
  ACCUMULATED: "accumulated_holiday_quota",
  SPECIAL: "special_leave_quota",
  MATERNITY: "maternity_leave_quota",
  ORDINATION: "ordination_leave_quota",
  TRAINING: "training_leave_quota",
  UNPAID: "unpaid_leave_quota",
};

let pendingTableReady = false;
async function ensurePendingActionTable() {
  if (pendingTableReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS line_pending_actions (
      line_user_id TEXT PRIMARY KEY,
      action_type VARCHAR(50) NOT NULL,
      ref_id INTEGER NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes')
    );
  `);
  pendingTableReady = true;
}

/** ฟังก์ชันกลางสำหรับดำเนินการอนุมัติ / ไม่อนุมัติใบลาผ่านกลไกเดิมของระบบ */
async function executeLeaveDecision(params: {
  leaveId: number;
  decision: "approved" | "rejected";
  reviewer: { id: number; full_name: string; role: string };
  replyToken: string;
  customNote?: string;
  notifyEmployeeMode: string;
}) {
  const { leaveId, decision, reviewer, replyToken, customNote, notifyEmployeeMode } = params;
  const noteText = customNote
    ? `${customNote} (ผ่าน LINE โดย ${reviewer.full_name})`
    : `${decision === "approved" ? "อนุมัติ" : "ไม่อนุมัติ"}ผ่าน LINE โดย ${reviewer.full_name}`;

  const result = await withTransaction(async (client) => {
    const lrRes = await client.query(
      `SELECT lr.*,
              COALESCE(lt.name, lr.leave_type_name) AS leave_type_name,
              COALESCE(lt.code, lr.leave_type_code) AS leave_type_code,
              COALESCE(lt.unit, lr.unit) AS unit,
              e.full_name AS employee_name, e.emp_code, e.line_user_id AS employee_line_user_id
       FROM leave_requests lr
       LEFT JOIN leave_types lt ON lr.leave_type_id = lt.id
       JOIN employees e ON lr.employee_id = e.id
       WHERE lr.id = $1 FOR UPDATE OF lr`,
      [leaveId]
    );
    if (lrRes.rows.length === 0) {
      return { alreadyHandled: true, message: `ไม่พบใบลา #${leaveId} ในระบบ` };
    }
    const lr = lrRes.rows[0];
    if (lr.status !== "pending") {
      return {
        alreadyHandled: true,
        message: `ℹ️ ใบลา #${leaveId} (${lr.employee_name}) ถูกดำเนินการเป็น "${lr.status}" ไปเรียบร้อยแล้ว`,
      };
    }

    const { newChain, nextStep, finalStatus, nextApproverIds } = await advanceApprovalChain(
      client,
      {
        existingChain: lr.approval_chain || [],
        currentStep: lr.current_step || 1,
        decision,
        reviewerId: Number(reviewer.id),
        note: noteText,
      }
    );

    if (finalStatus === "approved") {
      const quotaCol = QUOTA_COLUMN_MAP[String(lr.leave_type_code || "").toUpperCase()];
      if (quotaCol) {
        await client.query(
          `UPDATE employees SET ${quotaCol} = GREATEST(0, ${quotaCol} - $1) WHERE id = $2`,
          [Number(lr.amount), lr.employee_id]
        );
      }
    }

    await client.query(
      `UPDATE leave_requests
       SET status = $1, reviewed_by = $2, reviewed_at = NOW(),
           review_note = $3, current_step = $4, approval_chain = $5::jsonb
       WHERE id = $6`,
      [
        finalStatus,
        Number(reviewer.id),
        noteText,
        nextStep,
        JSON.stringify(newChain),
        leaveId,
      ]
    );

    if (finalStatus === "pending" && nextApproverIds.length > 0) {
      for (const targetId of nextApproverIds) {
        await client.query(
          `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
          [
            targetId,
            `คำขอลาส่งต่อรออนุมัติ (ขั้น ${nextStep}/${lr.total_steps || newChain.length})`,
            `${lr.employee_name} • ${lr.leave_type_name} ${lr.amount} ${lr.unit === "hour" ? "ชม." : "วัน"}`,
          ]
        );
      }
    } else {
      const reasonSuffix = customNote ? ` | เหตุผล: ${customNote}` : "";
      await client.query(
        `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,$4)`,
        [
          lr.employee_id,
          finalStatus === "approved" ? "อนุมัติคำขอลาแล้ว ✅" : "คำขอลาไม่ผ่านการอนุมัติ ❌",
          `${lr.leave_type_name} จำนวน ${lr.amount} ${lr.unit === "hour" ? "ชม." : "วัน"} (โดย ${reviewer.full_name})${reasonSuffix}`,
          finalStatus === "approved" ? "success" : "error",
        ]
      );
    }

    return {
      alreadyHandled: false,
      lr,
      finalStatus,
      nextStep,
      totalSteps: lr.total_steps || newChain.length,
      nextApproverIds,
    };
  });

  if (result.alreadyHandled) {
    await replyLineText(replyToken, String(result.message));
    return;
  }

  const { lr, finalStatus, nextStep, totalSteps, nextApproverIds } = result as {
    lr: Record<string, unknown>;
    finalStatus: string;
    nextStep: number;
    totalSteps: number;
    nextApproverIds: number[];
  };
  const unitLabel = lr.unit === "hour" ? "ชม." : "วัน";

  if (finalStatus === "pending") {
    await replyLineText(
      replyToken,
      `✅ บันทึกการอนุมัติขั้นของคุณแล้ว\nใบลา #${leaveId} (${lr.employee_name}) ถูกส่งต่อไปยังผู้อนุมัติขั้น ${nextStep}/${totalSteps}`
    );
    if (nextApproverIds.length > 0) {
      await sendPushToEmployees(nextApproverIds, {
        title: "คำขอลาส่งต่อรออนุมัติ 📋",
        body: `${lr.employee_name} • ${lr.leave_type_name} ${lr.amount} ${unitLabel}`,
        url: "/?tab=hr&sub=approvals",
      });
      const nextUsers = await query(
        `SELECT id, line_user_id FROM employees WHERE id = ANY($1::int[]) AND line_user_id IS NOT NULL`,
        [nextApproverIds]
      );
      for (const nu of nextUsers.rows) {
        await pushLineFlex(
          String(nu.line_user_id),
          `คำขอลาส่งต่อรออนุมัติ: ${lr.employee_name}`,
          buildLeaveApprovalFlex({
            leaveId,
            employeeName: String(lr.employee_name),
            empCode: String(lr.emp_code),
            leaveTypeName: String(lr.leave_type_name),
            startDate: String(lr.start_date).slice(0, 10),
            endDate: String(lr.end_date).slice(0, 10),
            amountLabel: `${lr.amount} ${unitLabel}`,
            reason: String(lr.reason || ""),
            stepLabel: `ส่งต่อขั้น ${nextStep}/${totalSteps}`,
          }),
          { employeeId: Number(nu.id), eventType: "leave_forward" }
        );
      }
    }
  } else {
    const reasonLine = customNote ? `\nเหตุผล: ${customNote}` : "";
    await replyLineText(
      replyToken,
      finalStatus === "approved"
        ? `✅ อนุมัติใบลา #${leaveId} ของ ${lr.employee_name} เรียบร้อยแล้ว`
        : `❌ บันทึกไม่อนุมัติใบลา #${leaveId} ของ ${lr.employee_name} เรียบร้อยแล้ว${reasonLine}`
    );

    const title = finalStatus === "approved" ? "อนุมัติคำขอลาแล้ว ✅" : "คำขอลาไม่ผ่านการอนุมัติ ❌";
    const bodyText = `${lr.leave_type_name} จำนวน ${lr.amount} ${unitLabel} (โดย ${reviewer.full_name})${customNote ? `\nเหตุผล: ${customNote}` : ""}`;

    // แจ้งผลพนักงานผ่าน Web Push (ฟรีไม่จำกัด)
    const pwaSentCount = await sendPushToEmployee(Number(lr.employee_id), {
      title,
      body: bodyText,
      url: "/?tab=employee",
    });

    // ส่ง LINE Push กลับพนักงานตามนโยบายประหยัดโควตา
    if (
      lr.employee_line_user_id &&
      (notifyEmployeeMode === "always_line" ||
        (notifyEmployeeMode === "pwa_first" && pwaSentCount === 0))
    ) {
      await pushLineText(
        String(lr.employee_line_user_id),
        `${title}\n${bodyText}`,
        { employeeId: Number(lr.employee_id), eventType: "leave_result" }
      );
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensurePendingActionTable();

    const rawBody = await req.text();
    const signature = req.headers.get("x-line-signature");
    const cfg = await getLineConfig();

    if (!verifyLineSignature(rawBody, signature, cfg.channelSecret)) {
      return NextResponse.json({ ok: false, error: "Invalid LINE signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const events = Array.isArray(payload.events) ? payload.events : [];

    for (const ev of events) {
      const lineUserId = String(ev.source?.userId || "");
      const replyToken = String(ev.replyToken || "");
      if (!lineUserId || !replyToken) continue;

      // =========================================================
      // 1. รับคำสั่งจากการกดปุ่ม Postback (อนุมัติ / ไม่อนุมัติ)
      // =========================================================
      if (ev.type === "postback" && ev.postback?.data) {
        const params = new URLSearchParams(String(ev.postback.data));
        const action = params.get("action");
        const leaveId = Number(params.get("id") || 0);
        const decision = params.get("decision") === "approved" ? "approved" : "rejected";

        if (action !== "leave_decision" || !leaveId) continue;

        const revRes = await query(
          `SELECT id, full_name, role FROM employees WHERE line_user_id = $1 AND status != 'resigned' LIMIT 1`,
          [lineUserId]
        );
        if (revRes.rows.length === 0) {
          await replyLineText(
            replyToken,
            "⚠️ บัญชี LINE ของคุณยังไม่ได้เชื่อมต่อกับระบบ HRPAYs กรุณาเชื่อมต่อในหน้าโปรไฟล์ก่อนดำเนินการครับ"
          );
          continue;
        }
        const reviewer = {
          id: Number(revRes.rows[0].id),
          full_name: String(revRes.rows[0].full_name || ""),
          role: String(revRes.rows[0].role || ""),
        };

        // ถ้ากด "ไม่อนุมัติ" -> ถามเหตุผลก่อน (ไม่เสียโควตา Push)
        if (decision === "rejected") {
          await query(
            `INSERT INTO line_pending_actions (line_user_id, action_type, ref_id, expires_at)
             VALUES ($1, 'reject_leave_reason', $2, NOW() + INTERVAL '10 minutes')
             ON CONFLICT (line_user_id)
             DO UPDATE SET action_type = 'reject_leave_reason', ref_id = $2, expires_at = NOW() + INTERVAL '10 minutes'`,
            [lineUserId, leaveId]
          );
          await replyLineText(
            replyToken,
            `📝 กรุณาพิมพ์ "เหตุผลที่ไม่อนุมัติ" สำหรับใบลา #${leaveId} ส่งในแชตนี้ได้เลยครับ\n(พิมพ์ "-" หากไม่ระบุเหตุผล หรือพิมพ์ "ยกเลิก" เพื่อยกเลิก)`
          );
          continue;
        }

        // ถ้ากด "อนุมัติ" -> ดำเนินการทันที
        try {
          await executeLeaveDecision({
            leaveId,
            decision: "approved",
            reviewer,
            replyToken,
            notifyEmployeeMode: cfg.notifyEmployeeMode,
          });
        } catch (innerErr) {
          await replyLineText(
            replyToken,
            `⚠️ ไม่สามารถดำเนินการได้: ${innerErr instanceof Error ? innerErr.message : "ข้อผิดพลาด"}`
          );
        }
        continue;
      }

      // =========================================================
      // 2. รับข้อความจากผู้ใช้ (เหตุผลไม่อนุมัติ / ปุ่ม "วันลาคงเหลือ")
      // =========================================================
      if (ev.type === "message" && ev.message?.type === "text") {
        const text = String(ev.message.text || "").trim();

        // 2.1 เช็กว่าหัวหน้ากำลังรอพิมพ์เหตุผลไม่อนุมัติอยู่หรือไม่
        let pendingRows: Array<{ action_type: string; ref_id: number }> = [];
        try {
          const pendingRes = await query(
            `SELECT action_type, ref_id
             FROM line_pending_actions
             WHERE line_user_id = $1 AND expires_at > NOW()
             LIMIT 1`,
            [lineUserId]
          );
          pendingRows = pendingRes.rows as Array<{ action_type: string; ref_id: number }>;
        } catch {
          pendingRows = [];
        }

        if (pendingRows.length > 0 && pendingRows[0].action_type === "reject_leave_reason") {
          const leaveId = Number(pendingRows[0].ref_id);
          await query(`DELETE FROM line_pending_actions WHERE line_user_id = $1`, [lineUserId]);

          if (text === "ยกเลิก" || text.toLowerCase() === "cancel") {
            await replyLineText(replyToken, `ยกเลิกการไม่อนุมัติใบลา #${leaveId} แล้วครับ`);
            continue;
          }

          const revRes = await query(
            `SELECT id, full_name, role FROM employees WHERE line_user_id = $1 AND status != 'resigned' LIMIT 1`,
            [lineUserId]
          );
          if (revRes.rows.length === 0) {
            await replyLineText(replyToken, "⚠️ ไม่พบข้อมูลผู้ใช้งาน กรุณาเชื่อมต่อ LINE ใหม่อีกครั้ง");
            continue;
          }

          try {
            const reviewer = {
              id: Number(revRes.rows[0].id),
              full_name: String(revRes.rows[0].full_name || ""),
              role: String(revRes.rows[0].role || ""),
            };
            await executeLeaveDecision({
              leaveId,
              decision: "rejected",
              reviewer,
              replyToken,
              customNote: text === "-" ? "" : text,
              notifyEmployeeMode: cfg.notifyEmployeeMode,
            });
          } catch (innerErr) {
            await replyLineText(
              replyToken,
              `⚠️ ไม่สามารถดำเนินการได้: ${innerErr instanceof Error ? innerErr.message : "ข้อผิดพลาด"}`
            );
          }
          continue;
        }

        // 2.2 พนักงานกดปุ่ม Rich Menu "วันลาคงเหลือ" (หรือพิมพ์ "วันลา")
        if (text === "วันลา" || text.includes("วันลาคงเหลือ")) {
          const empRes = await query(
            `SELECT full_name, emp_code,
                    annual_leave_quota, sick_leave_quota, personal_leave_quota,
                    accumulated_holiday_quota, special_leave_quota,
                    maternity_leave_quota, ordination_leave_quota,
                    training_leave_quota, unpaid_leave_quota
             FROM employees
             WHERE line_user_id = $1 AND status != 'resigned'
             LIMIT 1`,
            [lineUserId]
          );

          if (empRes.rows.length === 0) {
            await replyLineText(
              replyToken,
              "⚠️ บัญชี LINE นี้ยังไม่ได้เชื่อมต่อกับ HRPAYs\nกรุณาเข้าเว็บ HRPAYs ด้วยรหัสพนักงาน แล้วกดปุ่ม 'เชื่อมต่อ LINE' ในหน้าโปรไฟล์ครับ"
            );
            continue;
          }

          const emp = empRes.rows[0];
          const balanceMsg = [
            `📋 วันลาคงเหลือของคุณ ${emp.full_name} (${emp.emp_code})`,
            `• ลาพักร้อน: ${Number(emp.annual_leave_quota ?? 0)} วัน`,
            `• ลาป่วย: ${Number(emp.sick_leave_quota ?? 0)} วัน`,
            `• ลากิจ: ${Number(emp.personal_leave_quota ?? 0)} ชม.`,
            `• วันหยุดสะสม: ${Number(emp.accumulated_holiday_quota ?? 0)} วัน`,
            `• วันหยุดพิเศษ: ${Number(emp.special_leave_quota ?? 0)} วัน`,
            `• ลาคลอดบุตร: ${Number(emp.maternity_leave_quota ?? 98)} วัน`,
            `• ลาบวช/พิธีทางศาสนา: ${Number(emp.ordination_leave_quota ?? 15)} วัน`,
            `• ลาฝึกอบรม/สัมมนา: ${Number(emp.training_leave_quota ?? 5)} วัน`,
            `• ลาไม่รับค่าจ้าง (LWP): ${Number(emp.unpaid_leave_quota ?? 30)} วัน`,
          ].join("\n");

          await replyLineText(replyToken, balanceMsg);
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("LINE webhook error:", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}