import type { PoolClient } from "pg";
import type { ApprovalStep } from "@/types/hr";

export async function buildApprovalChain(
  client: PoolClient,
  requestType: "leave" | "ot" | "expense" | "offsite" | "shift_swap",
  requesterId: number
): Promise<{ chain: ApprovalStep[]; totalSteps: number; firstApproverIds: number[] }> {
  const wfRes = await client.query(
    `SELECT * FROM approval_workflows WHERE request_type = $1 AND is_active = TRUE LIMIT 1`,
    [requestType]
  );

  const empRes = await client.query(
    `SELECT e.id, e.full_name, e.manager_id, e.custom_approval_chain, m.full_name AS manager_name
     FROM employees e
     LEFT JOIN employees m ON e.manager_id = m.id
     WHERE e.id = $1`,
    [requesterId]
  );
  const emp = empRes.rows[0];

  const customSteps = Array.isArray(emp?.custom_approval_chain)
    ? emp.custom_approval_chain
    : [];

  const rawSteps: Array<{
    step: number;
    approver_type: "direct_manager" | "role" | "employee";
    approver_role?: string;
    approver_id?: number | null;
    label: string;
  }> =
    customSteps.length > 0
      ? customSteps
      : wfRes.rows[0]?.steps_config || [
          { step: 1, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล (HR)" },
        ];

  const chain: ApprovalStep[] = [];
  for (let i = 0; i < rawSteps.length; i++) {
    const cfg = rawSteps[i];
    if (cfg.approver_type === "direct_manager") {
      if (emp?.manager_id && Number(emp.manager_id) !== Number(requesterId)) {
        chain.push({
          step: chain.length + 1,
          approver_type: "direct_manager",
          approver_id: Number(emp.manager_id),
          approver_name: emp.manager_name || "หัวหน้างานโดยตรง",
          status: "pending",
        });
      } else {
        chain.push({
          step: chain.length + 1,
          approver_type: "role",
          approver_role: "manager",
          approver_name: "หัวหน้างาน / ผู้จัดการ",
          status: "pending",
        });
      }
    } else if (cfg.approver_type === "employee" && cfg.approver_id) {
      const targetRes = await client.query(`SELECT id, full_name FROM employees WHERE id = $1`, [
        Number(cfg.approver_id),
      ]);
      const target = targetRes.rows[0];
      chain.push({
        step: chain.length + 1,
        approver_type: "employee",
        approver_id: target ? Number(target.id) : Number(cfg.approver_id),
        approver_name: target?.full_name || cfg.label || "ผู้อนุมัติที่กำหนด",
        status: "pending",
      });
    } else {
      chain.push({
        step: chain.length + 1,
        approver_type: "role",
        approver_role: cfg.approver_role || "hr",
        approver_name: cfg.label || `บทบาท ${cfg.approver_role || "hr"}`,
        status: "pending",
      });
    }
  }

  if (chain.length === 0) {
    chain.push({
      step: 1,
      approver_type: "role",
      approver_role: "hr",
      approver_name: "ฝ่ายบุคคล (HR)",
      status: "pending",
    });
  }

  const first = chain[0];
  let firstApproverIds: number[] = [];
  if (first.approver_id) {
    firstApproverIds = [first.approver_id];
  } else if (first.approver_role) {
    const roleEmps = await client.query(
      `SELECT id FROM employees WHERE role = $1 AND status != 'resigned'`,
      [first.approver_role]
    );
    firstApproverIds = roleEmps.rows.map((r) => Number(r.id));
  }

  return { chain, totalSteps: chain.length, firstApproverIds };
}

export async function advanceApprovalChain(
  client: PoolClient,
  params: {
    existingChain: ApprovalStep[];
    currentStep: number;
    decision: "approved" | "rejected";
    reviewerId?: number;
    note?: string;
  }
): Promise<{
  newChain: ApprovalStep[];
  nextStep: number;
  finalStatus: "pending" | "approved" | "rejected";
  nextApproverIds: number[];
}> {
  const { existingChain, currentStep, decision, reviewerId, note = "" } = params;

  let reviewerName = "ผู้อนุมัติ";
  let reviewerRole = "hr";
  if (reviewerId) {
    const rRes = await client.query(`SELECT full_name, role FROM employees WHERE id = $1`, [
      Number(reviewerId),
    ]);
    if (rRes.rows[0]) {
      reviewerName = rRes.rows[0].full_name;
      reviewerRole = rRes.rows[0].role;
    }
  }

  const chain: ApprovalStep[] =
    Array.isArray(existingChain) && existingChain.length > 0
      ? existingChain.map((s) => ({ ...s }))
      : [
          {
            step: 1,
            approver_type: "role",
            approver_role: "hr",
            approver_name: reviewerName,
            status: "pending",
          },
        ];

  const idx = Math.max(0, Math.min(chain.length - 1, (currentStep || 1) - 1));
  const stepObj = chain[idx];

  const isAuthorized =
    !reviewerId ||
    reviewerRole === "admin" ||
    reviewerRole === "hr" ||
    (stepObj.approver_id && Number(stepObj.approver_id) === Number(reviewerId)) ||
    (stepObj.approver_role && stepObj.approver_role === reviewerRole);

  if (!isAuthorized) {
    throw new Error(`คุณไม่มีสิทธิ์อนุมัติในขั้นที่ ${stepObj.step} (ต้องรอ ${stepObj.approver_name})`);
  }

  stepObj.status = decision;
  stepObj.acted_at = new Date().toISOString();
  stepObj.note =
    note || (decision === "approved" ? `อนุมัติโดย ${reviewerName}` : `ปฏิเสธโดย ${reviewerName}`);
  if (reviewerName) {
    stepObj.approver_name = `${stepObj.approver_name} (${reviewerName})`;
  }

  if (decision === "rejected") {
    return {
      newChain: chain,
      nextStep: currentStep || 1,
      finalStatus: "rejected",
      nextApproverIds: [],
    };
  }

  const nextIdx = idx + 1;
  if (nextIdx < chain.length) {
    const nextStepObj = chain[nextIdx];
    let nextApproverIds: number[] = [];
    if (nextStepObj.approver_id) {
      nextApproverIds = [nextStepObj.approver_id];
    } else if (nextStepObj.approver_role) {
      const roleEmps = await client.query(
        `SELECT id FROM employees WHERE role = $1 AND status != 'resigned'`,
        [nextStepObj.approver_role]
      );
      nextApproverIds = roleEmps.rows.map((r) => Number(r.id));
    }
    return {
      newChain: chain,
      nextStep: nextIdx + 1,
      finalStatus: "pending",
      nextApproverIds,
    };
  }

  return {
    newChain: chain,
    nextStep: chain.length,
    finalStatus: "approved",
    nextApproverIds: [],
  };
}