import { NextRequest, NextResponse, after } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { advanceApprovalChain, buildApprovalChain } from "@/lib/approval";
import { sendPushToEmployee, sendPushToEmployees, sendPushToRoles } from "@/lib/push";
import {
  buildLeaveApprovalFlex,
  getLineConfig,
  pushLineFlex,
  pushLineText,
} from "@/lib/line";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { action, payload } = body;

    switch (action) {
      case "create_ot": {
        const { employeeId, otDate, startTime, endTime, hours, rewardType = "pay", reason = "" } = payload;
        const created = await withTransaction(async (client) => {
          const { chain, totalSteps, firstApproverIds } = await buildApprovalChain(
            client,
            "ot",
            Number(employeeId)
          );
          const res = await client.query(
            `INSERT INTO overtime_requests (employee_id, ot_date, start_time, end_time, hours, reward_type, reason, status, current_step, total_steps, approval_chain)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',1,$8,$9::jsonb) RETURNING *`,
            [
              Number(employeeId),
              otDate,
              startTime,
              endTime,
              Number(hours),
              rewardType,
              reason,
              totalSteps,
              JSON.stringify(chain),
            ]
          );
          for (const targetId of firstApproverIds.length > 0 ? firstApproverIds : [1]) {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
              [targetId, `คำขอ OT ใหม่ (${hours} ชม.)`, `วันที่ ${otDate} • รออนุมัติขั้น 1/${totalSteps}`]
            );
          }
          return res.rows[0];
        });
        await sendPushToRoles(["hr", "admin", "manager"], {
          title: `คำขอ OT ใหม่ (${hours} ชม.) 🌙`,
          body: `วันที่ ${otDate} • ${reason || "รออนุมัติ"}`,
        });
        return NextResponse.json({ ok: true, overtimeRequest: created });
      }

      case "review_overtime":
      case "review_ot": {
        const { id, status, reviewerId, note = "" } = payload;
        const updated = await withTransaction(async (client) => {
          const otRes = await client.query(`SELECT * FROM overtime_requests WHERE id = $1 FOR UPDATE`, [Number(id)]);
          if (otRes.rows.length === 0) throw new Error("ไม่พบคำขอ OT");
          const ot = otRes.rows[0];
          const { newChain, nextStep, finalStatus, nextApproverIds } = await advanceApprovalChain(client, {
            existingChain: ot.approval_chain || [],
            currentStep: ot.current_step || 1,
            decision: status,
            reviewerId: reviewerId ? Number(reviewerId) : undefined,
            note,
          });

          const res = await client.query(
            `UPDATE overtime_requests SET status = $1, current_step = $2, approval_chain = $3::jsonb WHERE id = $4 RETURNING *`,
            [finalStatus, nextStep, JSON.stringify(newChain), Number(id)]
          );

          if (finalStatus === "approved" && ot.status !== "approved" && ot.reward_type === "time_bank") {
            await client.query(
              `UPDATE employees SET time_bank_hours = COALESCE(time_bank_hours, 0) + $1 WHERE id = $2`,
              [Number(ot.hours), ot.employee_id]
            );
            await client.query(
              `INSERT INTO time_bank_logs (employee_id, action_type, hours, note, status)
               VALUES ($1, 'earn_ot', $2, $3, 'approved')`,
              [ot.employee_id, Number(ot.hours), `สะสมชั่วโมงจาก OT วันที่ ${String(ot.ot_date).slice(0, 10)}`]
            );
          }

          if (finalStatus === "pending" && nextApproverIds.length > 0) {
            for (const targetId of nextApproverIds) {
              await client.query(
                `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
                [targetId, `คำขอ OT ส่งต่อรออนุมัติ (ขั้น ${nextStep}/${ot.total_steps || newChain.length})`, `จำนวน ${ot.hours} ชม.`]
              );
            }
          } else {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,$4)`,
              [
                ot.employee_id,
                finalStatus === "approved" ? "อนุมัติคำขอ OT แล้ว ✅" : "คำขอ OT ไม่ผ่านการอนุมัติ ❌",
                `OT ${ot.hours} ชม. วันที่ ${String(ot.ot_date).slice(0, 10)}`,
                finalStatus === "approved" ? "success" : "error",
              ]
            );
          }
          return res.rows[0];
        });
        if (updated.status !== "pending") {
          await sendPushToEmployee(Number(updated.employee_id), {
            title: updated.status === "approved" ? "อนุมัติคำขอ OT แล้ว ✅" : "คำขอ OT ไม่ผ่านการอนุมัติ ❌",
            body: `OT ${updated.hours} ชม. วันที่ ${String(updated.ot_date).slice(0, 10)}`,
          });
        }
        return NextResponse.json({ ok: true, overtimeRequest: updated });
      }

      case "review_leave": {
        const { id, status, reviewerId, note = "" } = payload;
        const QUOTA_COL: Record<string, string> = {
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
        const updated = await withTransaction(async (client) => {
          const lrRes = await client.query(
            `SELECT lr.*,
                    COALESCE(lt.name, lr.leave_type_name) AS leave_type_name,
                    COALESCE(lt.code, lr.leave_type_code) AS leave_type_code,
                    COALESCE(lt.unit, lr.unit) AS unit,
                    e.full_name AS employee_name,
                    e.emp_code,
                    e.line_user_id AS employee_line_user_id
             FROM leave_requests lr
             LEFT JOIN leave_types lt ON lr.leave_type_id = lt.id
             JOIN employees e ON lr.employee_id = e.id
             WHERE lr.id = $1 FOR UPDATE OF lr`,
            [Number(id)]
          );
          if (lrRes.rows.length === 0) throw new Error("ไม่พบคำขอลา");
          const lr = lrRes.rows[0];
          if (lr.status !== "pending") throw new Error("คำขอลานี้ถูกดำเนินการไปแล้ว");

          const { newChain, nextStep, finalStatus, nextApproverIds } = await advanceApprovalChain(client, {
            existingChain: lr.approval_chain || [],
            currentStep: lr.current_step || 1,
            decision: status,
            reviewerId: reviewerId ? Number(reviewerId) : undefined,
            note,
          });

          if (finalStatus === "approved") {
            const quotaCol = QUOTA_COL[String(lr.leave_type_code || "").toUpperCase()];
            if (quotaCol) {
              await client.query(
                `UPDATE employees SET ${quotaCol} = GREATEST(0, ${quotaCol} - $1) WHERE id = $2`,
                [Number(lr.amount), lr.employee_id]
              );
            }
          }

          const res = await client.query(
            `UPDATE leave_requests
             SET status = $1, reviewed_by = $2, reviewed_at = NOW(), review_note = $3,
                 current_step = $4, approval_chain = $5::jsonb
             WHERE id = $6
             RETURNING *`,
            [finalStatus, reviewerId ? Number(reviewerId) : null, note, nextStep, JSON.stringify(newChain), Number(id)]
          );

          if (finalStatus === "pending" && nextApproverIds.length > 0) {
            for (const targetId of nextApproverIds) {
              await client.query(
                `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
                [
                  targetId,
                  `คำขอลาส่งต่อรออนุมัติ (ขั้น ${nextStep}/${lr.total_steps || newChain.length})`,
                  `${lr.leave_type_name} จำนวน ${lr.amount} ${lr.unit === "hour" ? "ชม." : "วัน"}`,
                ]
              );
            }
          } else {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,$4)`,
              [
                lr.employee_id,
                finalStatus === "approved" ? "อนุมัติคำขอลาแล้ว ✅" : "คำขอลาไม่ผ่านการอนุมัติ ❌",
                `${lr.leave_type_name} จำนวน ${lr.amount} ${lr.unit === "hour" ? "ชม." : "วัน"} ${note ? `(${note})` : ""}`,
                finalStatus === "approved" ? "success" : "error",
              ]
            );
          }
          return {
            ...res.rows[0],
            leave_type_name: lr.leave_type_name,
            unit: lr.unit,
            employee_name: lr.employee_name,
            emp_code: lr.emp_code,
            employee_line_user_id: lr.employee_line_user_id,
            total_steps: lr.total_steps || newChain.length,
            nextApproverIds,
          };
        });

        const unitLabel = updated.unit === "hour" ? "ชม." : "วัน";

        after(async () => {
          if (updated.status === "pending") {
            const nextIds = Array.isArray(updated.nextApproverIds) ? (updated.nextApproverIds as number[]) : [];
            if (nextIds.length > 0) {
              await sendPushToEmployees(nextIds, {
                title: "คำขอลาส่งต่อรออนุมัติ 📋",
                body: `${updated.leave_type_name} จำนวน ${updated.amount} ${unitLabel}`,
                url: "/admin?tab=approvals",
              });
              try {
                const nextUsers = await query(
                  `SELECT id, line_user_id FROM employees WHERE id = ANY($1::int[]) AND line_user_id IS NOT NULL`,
                  [nextIds]
                );
                for (const nu of nextUsers.rows) {
                  await pushLineFlex(
                    String(nu.line_user_id),
                    `คำขอลาส่งต่อรออนุมัติ: ${updated.employee_name}`,
                    buildLeaveApprovalFlex({
                      leaveId: Number(updated.id),
                      employeeName: String(updated.employee_name || ""),
                      empCode: String(updated.emp_code || ""),
                      leaveTypeName: String(updated.leave_type_name || ""),
                      startDate: String(updated.start_date).slice(0, 10),
                      endDate: String(updated.end_date).slice(0, 10),
                      amountLabel: `${updated.amount} ${unitLabel}`,
                      reason: String(updated.reason || ""),
                      stepLabel: `ส่งต่อขั้น ${updated.current_step}/${updated.total_steps}`,
                    }),
                    { employeeId: Number(nu.id), eventType: "leave_forward" }
                  );
                }
              } catch {
                // ignore LINE push errors
              }
            } else {
              await sendPushToRoles(["hr", "admin"], {
                title: "คำขอลาส่งต่อรออนุมัติ 📋",
                body: `${updated.leave_type_name} จำนวน ${updated.amount} ${unitLabel}`,
                url: "/admin?tab=approvals",
              });
            }
          } else {
            const title =
              updated.status === "approved" ? "อนุมัติคำขอลาแล้ว ✅" : "คำขอลาไม่ผ่านการอนุมัติ ❌";
            const bodyText = `${updated.leave_type_name} จำนวน ${updated.amount} ${unitLabel}${note ? `\nเหตุผล: ${note}` : ""}`;

            const pwaSentCount = await sendPushToEmployee(Number(updated.employee_id), {
              title,
              body: bodyText,
              url: "/?tab=employee",
            });

            try {
              const cfg = await getLineConfig();
              if (
                updated.employee_line_user_id &&
                (cfg.notifyEmployeeMode === "always_line" ||
                  (cfg.notifyEmployeeMode === "pwa_first" && pwaSentCount === 0))
              ) {
                await pushLineText(
                  String(updated.employee_line_user_id),
                  `${title}\n${bodyText}`,
                  { employeeId: Number(updated.employee_id), eventType: "leave_result" }
                );
              }
            } catch {
              // ignore LINE push errors
            }
          }
        });
        return NextResponse.json({ ok: true, leaveRequest: updated });
      }

      case "redeem_time_bank": {
        const { employeeId, hours, redeemType = "redeem_leave", note = "" } = payload;
        const result = await withTransaction(async (client) => {
          const empRes = await client.query(`SELECT time_bank_hours FROM employees WHERE id = $1 FOR UPDATE`, [
            Number(employeeId),
          ]);
          if (empRes.rows.length === 0) throw new Error("ไม่พบพนักงาน");
          const current = Number(empRes.rows[0].time_bank_hours || 0);
          if (current < Number(hours)) {
            throw new Error(`ชั่วโมงสะสมไม่เพียงพอ (คงเหลือ ${current} ชม.)`);
          }
          await client.query(`UPDATE employees SET time_bank_hours = time_bank_hours - $1 WHERE id = $2`, [
            Number(hours),
            Number(employeeId),
          ]);
          if (redeemType === "redeem_leave") {
            const days = Number((Number(hours) / 8).toFixed(2));
            await client.query(
              `UPDATE employees SET accumulated_holiday_quota = accumulated_holiday_quota + $1 WHERE id = $2`,
              [days, Number(employeeId)]
            );
          }
          const logRes = await client.query(
            `INSERT INTO time_bank_logs (employee_id, action_type, hours, note, status)
             VALUES ($1, $2, $3, $4, 'approved') RETURNING *`,
            [Number(employeeId), redeemType, Number(hours), note || "แลกชั่วโมงสะสม"]
          );
          return logRes.rows[0];
        });
        return NextResponse.json({ ok: true, timeBankLog: result });
      }

      case "create_expense": {
        const { employeeId, category, amount, expenseDate, description = "", policyLimit = 5000 } = payload;
        if (Number(amount) > Number(policyLimit)) {
          return NextResponse.json(
            { ok: false, error: `ยอดเบิกเกินวงเงินนโยบาย (${policyLimit.toLocaleString()} บาท)` },
            { status: 400 }
          );
        }
        const created = await withTransaction(async (client) => {
          const { chain, totalSteps, firstApproverIds } = await buildApprovalChain(
            client,
            "expense",
            Number(employeeId)
          );
          const res = await client.query(
            `INSERT INTO expense_claims (employee_id, category, amount, expense_date, description, policy_limit, status, current_step, total_steps, approval_chain)
             VALUES ($1,$2,$3,$4,$5,$6,'pending',1,$7,$8::jsonb) RETURNING *`,
            [
              Number(employeeId),
              category,
              Number(amount),
              expenseDate,
              description,
              Number(policyLimit),
              totalSteps,
              JSON.stringify(chain),
            ]
          );
          for (const targetId of firstApproverIds.length > 0 ? firstApproverIds : [1]) {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
              [targetId, `ใบเบิกค่าใช้จ่ายใหม่ (${Number(amount).toLocaleString()} บ.)`, `${category} • รออนุมัติขั้น 1/${totalSteps}`]
            );
          }
          return res.rows[0];
        });
        await sendPushToRoles(["hr", "admin", "manager"], {
          title: `ใบเบิกค่าใช้จ่ายใหม่ (${Number(amount).toLocaleString()} บ.) 🧾`,
          body: `${category} • ${description || "รออนุมัติ"}`,
        });
        return NextResponse.json({ ok: true, expenseClaim: created });
      }

      case "review_expense": {
        const { id, status, reviewerId, note = "" } = payload;
        const updated = await withTransaction(async (client) => {
          const exRes = await client.query(`SELECT * FROM expense_claims WHERE id = $1 FOR UPDATE`, [Number(id)]);
          if (exRes.rows.length === 0) throw new Error("ไม่พบใบเบิกค่าใช้จ่าย");
          const ex = exRes.rows[0];
          const { newChain, nextStep, finalStatus, nextApproverIds } = await advanceApprovalChain(client, {
            existingChain: ex.approval_chain || [],
            currentStep: ex.current_step || 1,
            decision: status,
            reviewerId: reviewerId ? Number(reviewerId) : undefined,
            note,
          });
          const res = await client.query(
            `UPDATE expense_claims SET status = $1, current_step = $2, approval_chain = $3::jsonb WHERE id = $4 RETURNING *`,
            [finalStatus, nextStep, JSON.stringify(newChain), Number(id)]
          );
          if (finalStatus === "pending" && nextApproverIds.length > 0) {
            for (const targetId of nextApproverIds) {
              await client.query(
                `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
                [targetId, `ใบเบิกค่าใช้จ่ายส่งต่อรออนุมัติ (ขั้น ${nextStep}/${ex.total_steps || newChain.length})`, `${ex.category} (${ex.amount} บ.)`]
              );
            }
          } else {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,$4)`,
              [
                ex.employee_id,
                finalStatus === "approved" ? "อนุมัติเบิกค่าใช้จ่ายแล้ว ✅" : "คำขอเบิกค่าใช้จ่ายไม่ผ่าน ❌",
                `${ex.category} จำนวน ${Number(ex.amount).toLocaleString()} บาท`,
                finalStatus === "approved" ? "success" : "error",
              ]
            );
          }
          return res.rows[0];
        });
        if (updated.status !== "pending") {
          await sendPushToEmployee(Number(updated.employee_id), {
            title: updated.status === "approved" ? "อนุมัติเบิกค่าใช้จ่ายแล้ว ✅" : "คำขอเบิกค่าใช้จ่ายไม่ผ่าน ❌",
            body: `${updated.category} จำนวน ${Number(updated.amount).toLocaleString()} บาท`,
          });
        }
        return NextResponse.json({ ok: true, expenseClaim: updated });
      }

      case "create_offsite": {
        const {
          employeeId,
          requestType = "offsite_day",
          destination = "",
          startDatetime,
          endDatetime,
          isOvernight = false,
          allowanceRuleId = null,
          checkinLat = null,
          checkinLng = null,
          checkoutLat = null,
          checkoutLng = null,
          reason = "",
        } = payload;

        const created = await withTransaction(async (client) => {
          const start = new Date(startDatetime);
          const end = new Date(endDatetime);
          const diffHours = Math.max(0, Number(((end.getTime() - start.getTime()) / 3600000).toFixed(2)));

          let matchedRule = null;
          if (allowanceRuleId) {
            const rRes = await client.query(`SELECT * FROM allowance_rules WHERE id = $1`, [Number(allowanceRuleId)]);
            matchedRule = rRes.rows[0] || null;
          } else {
            const rRes = await client.query(
              `SELECT * FROM allowance_rules
               WHERE is_active = TRUE AND is_overnight = $1 AND min_hours <= $2
               ORDER BY amount DESC LIMIT 1`,
              [Boolean(isOvernight), diffHours]
            );
            matchedRule = rRes.rows[0] || null;
          }

          const allowanceAmount =
            matchedRule && diffHours >= Number(matchedRule.min_hours)
              ? Number(matchedRule.amount)
              : 0;

          const { chain, totalSteps, firstApproverIds } = await buildApprovalChain(
            client,
            "offsite",
            Number(employeeId)
          );

          const res = await client.query(
            `INSERT INTO offsite_requests (
              employee_id, request_type, destination, start_datetime, end_datetime,
              total_hours, is_overnight, allowance_rule_id, allowance_amount,
              checkin_lat, checkin_lng, checkout_lat, checkout_lng,
              reason, status, current_step, total_steps, approval_chain
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'pending',1,$15,$16::jsonb)
            RETURNING *`,
            [
              Number(employeeId),
              requestType,
              destination,
              startDatetime,
              endDatetime,
              diffHours,
              Boolean(isOvernight),
              matchedRule ? matchedRule.id : null,
              allowanceAmount,
              checkinLat !== null && checkinLat !== "" ? Number(checkinLat) : null,
              checkinLng !== null && checkinLng !== "" ? Number(checkinLng) : null,
              checkoutLat !== null && checkoutLat !== "" ? Number(checkoutLat) : null,
              checkoutLng !== null && checkoutLng !== "" ? Number(checkoutLng) : null,
              reason,
              totalSteps,
              JSON.stringify(chain),
            ]
          );

          for (const targetId of firstApproverIds.length > 0 ? firstApproverIds : [1]) {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
              [
                targetId,
                `คำขอออกนอกสถานที่ / เบี้ยเลี้ยงใหม่ (${diffHours} ชม.)`,
                `${destination} • เบี้ยเลี้ยง ${allowanceAmount.toLocaleString()} บ. (ขั้น 1/${totalSteps})`,
              ]
            );
          }
          return res.rows[0];
        });
        await sendPushToRoles(["hr", "admin", "manager"], {
          title: "คำขอออกนอกสถานที่ / เบี้ยเลี้ยงใหม่ 📍",
          body: `${destination} • รออนุมัติ`,
        });
        return NextResponse.json({ ok: true, offsiteRequest: created });
      }

      case "review_offsite": {
        const { id, status, reviewerId, note = "" } = payload;
        const updated = await withTransaction(async (client) => {
          const oRes = await client.query(`SELECT * FROM offsite_requests WHERE id = $1 FOR UPDATE`, [Number(id)]);
          if (oRes.rows.length === 0) throw new Error("ไม่พบคำขอออกนอกสถานที่");
          const o = oRes.rows[0];
          const { newChain, nextStep, finalStatus, nextApproverIds } = await advanceApprovalChain(client, {
            existingChain: o.approval_chain || [],
            currentStep: o.current_step || 1,
            decision: status,
            reviewerId: reviewerId ? Number(reviewerId) : undefined,
            note,
          });
          const res = await client.query(
            `UPDATE offsite_requests SET status = $1, current_step = $2, approval_chain = $3::jsonb WHERE id = $4 RETURNING *`,
            [finalStatus, nextStep, JSON.stringify(newChain), Number(id)]
          );
          if (finalStatus === "pending" && nextApproverIds.length > 0) {
            for (const targetId of nextApproverIds) {
              await client.query(
                `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
                [
                  targetId,
                  `คำขอออกนอกสถานที่ส่งต่อรออนุมัติ (ขั้น ${nextStep}/${o.total_steps || newChain.length})`,
                  `${o.destination} (${o.allowance_amount} บ.)`,
                ]
              );
            }
          } else {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,$4)`,
              [
                o.employee_id,
                finalStatus === "approved"
                  ? "อนุมัติคำขอออกนอกสถานที่ & เบี้ยเลี้ยงแล้ว ✅"
                  : "คำขอออกนอกสถานที่ไม่ได้รับอนุมัติ ❌",
                `${o.destination} • เบี้ยเลี้ยง ${Number(o.allowance_amount).toLocaleString()} บ. (จะคำนวณใน Payroll)`,
                finalStatus === "approved" ? "success" : "error",
              ]
            );
          }
          return res.rows[0];
        });
        if (updated.status !== "pending") {
          await sendPushToEmployee(Number(updated.employee_id), {
            title: updated.status === "approved" ? "อนุมัติคำขอออกนอกสถานที่แล้ว ✅" : "คำขอออกนอกสถานที่ไม่ได้รับอนุมัติ ❌",
            body: `${updated.destination} • เบี้ยเลี้ยง ${Number(updated.allowance_amount).toLocaleString()} บ.`,
          });
        }
        return NextResponse.json({ ok: true, offsiteRequest: updated });
      }

      case "upsert_allowance_rule": {
        const { id, name, ruleType = "offsite_day", minHours = 4, amount = 300, isOvernight = false, description = "" } =
          payload;
        if (id) {
          const res = await query(
            `UPDATE allowance_rules SET name=$1, rule_type=$2, min_hours=$3, amount=$4, is_overnight=$5, description=$6 WHERE id=$7 RETURNING *`,
            [name, ruleType, Number(minHours), Number(amount), Boolean(isOvernight), description, Number(id)]
          );
          return NextResponse.json({ ok: true, rule: res.rows[0] });
        }
        const res = await query(
          `INSERT INTO allowance_rules (name, rule_type, min_hours, amount, is_overnight, description) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [name, ruleType, Number(minHours), Number(amount), Boolean(isOvernight), description]
        );
        return NextResponse.json({ ok: true, rule: res.rows[0] });
      }

      case "delete_allowance_rule": {
        await query(`DELETE FROM allowance_rules WHERE id = $1`, [Number(payload.id)]);
        return NextResponse.json({ ok: true });
      }

      case "upsert_workflow": {
        const { requestType, name, stepsConfig } = payload;
        const res = await query(
          `INSERT INTO approval_workflows (request_type, name, steps_config, is_active)
           VALUES ($1, $2, $3::jsonb, TRUE)
           ON CONFLICT (request_type) DO UPDATE SET name = $2, steps_config = $3::jsonb, is_active = TRUE
           RETURNING *`,
          [requestType, name, JSON.stringify(stepsConfig)]
        );
        return NextResponse.json({ ok: true, workflow: res.rows[0] });
      }

      case "create_shift_swap": {
        const { requesterId, targetEmployeeId, swapDate, currentShiftCode, requestedShiftCode, reason = "" } = payload;
        const created = await withTransaction(async (client) => {
          const { chain, totalSteps, firstApproverIds } = await buildApprovalChain(
            client,
            "shift_swap",
            Number(requesterId)
          );
          const res = await client.query(
            `INSERT INTO shift_swaps (requester_id, target_employee_id, swap_date, current_shift_code, requested_shift_code, reason, status, current_step, total_steps, approval_chain)
             VALUES ($1,$2,$3,$4,$5,$6,'pending',1,$7,$8::jsonb) RETURNING *`,
            [
              Number(requesterId),
              Number(targetEmployeeId),
              swapDate,
              currentShiftCode,
              requestedShiftCode,
              reason,
              totalSteps,
              JSON.stringify(chain),
            ]
          );
          for (const targetId of firstApproverIds.length > 0 ? firstApproverIds : [1]) {
            await client.query(
              `INSERT INTO notifications (employee_id, title, message, type) VALUES ($1,$2,$3,'info')`,
              [targetId, `คำขอแลกกะงานใหม่ (${swapDate})`, `${currentShiftCode} → ${requestedShiftCode}`]
            );
          }
          return res.rows[0];
        });
        await sendPushToRoles(["hr", "admin", "manager"], {
          title: `คำขอแลกกะงานใหม่ (${swapDate}) 🔄`,
          body: `${currentShiftCode} → ${requestedShiftCode}`,
        });
        return NextResponse.json({ ok: true, shiftSwap: created });
      }

      case "review_shift_swap": {
        const { id, status, reviewerId, note = "" } = payload;
        const updated = await withTransaction(async (client) => {
          const ssRes = await client.query(`SELECT * FROM shift_swaps WHERE id = $1 FOR UPDATE`, [Number(id)]);
          if (ssRes.rows.length === 0) throw new Error("ไม่พบคำขอแลกกะ");
          const ss = ssRes.rows[0];
          const { newChain, nextStep, finalStatus } = await advanceApprovalChain(client, {
            existingChain: ss.approval_chain || [],
            currentStep: ss.current_step || 1,
            decision: status,
            reviewerId: reviewerId ? Number(reviewerId) : undefined,
            note,
          });
          const res = await client.query(
            `UPDATE shift_swaps SET status = $1, current_step = $2, approval_chain = $3::jsonb WHERE id = $4 RETURNING *`,
            [finalStatus, nextStep, JSON.stringify(newChain), Number(id)]
          );
          return res.rows[0];
        });
        if (updated.status !== "pending") {
          await sendPushToEmployee(Number(updated.requester_id), {
            title: updated.status === "approved" ? "อนุมัติคำขอแลกกะแล้ว ✅" : "คำขอแลกกะไม่ได้รับอนุมัติ ❌",
            body: `วันที่ ${String(updated.swap_date).slice(0, 10)} (${updated.current_shift_code} → ${updated.requested_shift_code})`,
          });
        }
        return NextResponse.json({ ok: true, shiftSwap: updated });
      }

      case "save_mood": {
        const { employeeId, moodEmoji, moodLabel, note = "" } = payload;
        const res = await query(
          `INSERT INTO daily_moods (employee_id, mood_emoji, mood_label, note, mood_date)
           VALUES ($1,$2,$3,$4,CURRENT_DATE)
           ON CONFLICT (employee_id, mood_date) DO UPDATE SET mood_emoji=$2, mood_label=$3, note=$4
           RETURNING *`,
          [Number(employeeId), moodEmoji, moodLabel, note]
        );
        return NextResponse.json({ ok: true, mood: res.rows[0] });
      }

      default:
        return NextResponse.json({ ok: false, error: `Unknown request action: ${action}` }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Request operation failed" },
      { status: 500 }
    );
  }
}