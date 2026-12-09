import { Employee } from "@/types/hr";

export type HrLevel = "officer" | "supervisor" | "manager";

export type AdminPermissionKey =
  | "access_admin"
  | "approvals_review"
  | "analytics_view"
  | "employees_create_edit"
  | "employees_view_salary"
  | "shifts_locations_manage"
  | "compliance_ats_manage"
  | "payroll_manage"
  | "company_system_settings"
  | "rbac_manage";

export interface PermissionMeta {
  key: AdminPermissionKey;
  label: string;
  desc: string;
  hrOrAdminOnly?: boolean;
}

export const ADMIN_PERMISSION_LIST: PermissionMeta[] = [
  {
    key: "approvals_review",
    label: "อนุมัติใบลา / OT / คำขอ",
    desc: "หัวหน้า/ผจก.แผนกอนุมัติเฉพาะทีมตนเอง • HR/Admin อนุมัติได้ทั้งองค์กร",
  },
  {
    key: "analytics_view",
    label: "ดู Dashboard สรุปเวลา (ขาด/ลา/มาสาย)",
    desc: "หัวหน้า/ผจก.แผนกดูสรุปทีมตนเอง • HR/Admin ดูภาพรวมทั้งองค์กร",
  },
  {
    key: "employees_create_edit",
    label: "เพิ่ม/แก้ไขทะเบียนพนักงาน (เฉพาะฝ่าย HR)",
    desc: "สงวนสิทธิ์เฉพาะฝ่าย HR (เจ้าหน้าที่/หัวหน้า/ผู้จัดการ) และ Admin เท่านั้น",
    hrOrAdminOnly: true,
  },
  {
    key: "employees_view_salary",
    label: "ดู/แก้ไขฐานเงินเดือนพนักงานคนอื่น",
    desc: "ค่าเริ่มต้นเปิดเฉพาะ ผู้จัดการ HR และ Admin (ซ่อนเงินเดือนจากเจ้าหน้าที่/หัวหน้า HR)",
    hrOrAdminOnly: true,
  },
  {
    key: "shifts_locations_manage",
    label: "จัดการแผนก / กะทำงาน / พิกัด GPS / วันหยุด",
    desc: "ตั้งค่าตารางกะ เวลาเข้า-ออก พิกัดลงเวลา และวันหยุดประจำปี",
    hrOrAdminOnly: true,
  },
  {
    key: "compliance_ats_manage",
    label: "กฎใบเตือน / ATS รับสมัครงาน / KPI / ทดลองงาน",
    desc: "บริหารงานบุคคลเชิงลึก สรรหาพนักงาน และประเมินผล",
    hrOrAdminOnly: true,
  },
  {
    key: "payroll_manage",
    label: "ระบบคำนวณเงินเดือน / ภาษี / ประกันสังคม",
    desc: "ประมวลผลเงินเดือน ออกสลิป 50 ทวิ และส่งออกไฟล์ธนาคาร/สรรพากร",
    hrOrAdminOnly: true,
  },
  {
    key: "company_system_settings",
    label: "ตั้งค่าบริษัท & สาขา / LINE OA & โควตา",
    desc: "จัดการข้อมูลนิติบุคคล สาขา และการเชื่อมต่อ LINE Messaging API",
    hrOrAdminOnly: true,
  },
];

export const HR_LEVEL_LABELS: Record<HrLevel, string> = {
  officer: "เจ้าหน้าที่ HR (HR Officer)",
  supervisor: "หัวหน้า HR (HR Supervisor)",
  manager: "ผู้จัดการ HR (HR Manager)",
};

export function normalizeHrLevel(raw?: string | null): HrLevel {
  if (raw === "manager" || raw === "supervisor" || raw === "officer") return raw;
  return "officer";
}

export function getRoleDisplayLabel(emp: Pick<Employee, "role" | "hr_level">): string {
  if (emp.role === "admin") return "ผู้ดูแลระบบ (Admin)";
  if (emp.role === "hr") {
    const lvl = normalizeHrLevel(emp.hr_level);
    if (lvl === "manager") return "ผู้จัดการ HR";
    if (lvl === "supervisor") return "หัวหน้า HR";
    return "เจ้าหน้าที่ HR";
  }
  if (emp.role === "manager") return "ผู้จัดการแผนก (Manager)";
  if (emp.role === "supervisor") return "หัวหน้างาน (Supervisor)";
  return "พนักงาน (Employee)";
}

/**
 * คำนวณสิทธิ์เริ่มต้นตามตำแหน่ง (Role) และระดับ HR (3 ระดับ: เจ้าหน้าที่ / หัวหน้า / ผู้จัดการ)
 */
export function getDefaultPermissions(
  role?: string | null,
  hrLevelRaw?: string | null
): Record<AdminPermissionKey, boolean> {
  const base: Record<AdminPermissionKey, boolean> = {
    access_admin: false,
    approvals_review: false,
    analytics_view: false,
    employees_create_edit: false,
    employees_view_salary: false,
    shifts_locations_manage: false,
    compliance_ats_manage: false,
    payroll_manage: false,
    company_system_settings: false,
    rbac_manage: false,
  };

  if (role === "admin") {
    return {
      access_admin: true,
      approvals_review: true,
      analytics_view: true,
      employees_create_edit: true,
      employees_view_salary: true,
      shifts_locations_manage: true,
      compliance_ats_manage: true,
      payroll_manage: true,
      company_system_settings: true,
      rbac_manage: true,
    };
  }

  // หัวหน้างาน / ผู้จัดการแผนกอื่น: แจ้งเตือน ขาด/ลา/มาสาย + อนุมัติทีมตนเองได้เหมือนเดิม แต่เพิ่มพนักงานใหม่ไม่ได้
  if (role === "supervisor" || role === "manager") {
    return {
      ...base,
      access_admin: true,
      approvals_review: true,
      analytics_view: true,
      employees_create_edit: false,
      employees_view_salary: false,
    };
  }

  // ฝ่ายบุคคล (HR 3 ระดับ: เจ้าหน้าที่ / หัวหน้า / ผู้จัดการ)
  if (role === "hr") {
    const lvl = normalizeHrLevel(hrLevelRaw);
    if (lvl === "officer") {
      return {
        ...base,
        access_admin: true,
        employees_create_edit: true,
        employees_view_salary: false,
        analytics_view: true,
      };
    }
    if (lvl === "supervisor") {
      return {
        ...base,
        access_admin: true,
        employees_create_edit: true,
        employees_view_salary: false,
        approvals_review: true,
        analytics_view: true,
        shifts_locations_manage: true,
        compliance_ats_manage: true,
      };
    }
    // lvl === "manager" (ผู้จัดการ HR)
    return {
      ...base,
      access_admin: true,
      employees_create_edit: true,
      employees_view_salary: true,
      approvals_review: true,
      analytics_view: true,
      shifts_locations_manage: true,
      compliance_ats_manage: true,
      payroll_manage: true,
      company_system_settings: true,
    };
  }

  return base;
}

/**
 * รวมสิทธิ์เริ่มต้น + สิทธิ์ปรับแต่งรายบุคคล (โดยบังคับกฎเหล็ก: แผนกอื่นที่ไม่ใช่ HR/Admin ห้ามเพิ่มพนักงานใหม่)
 */
export function resolveEmployeePermissions(
  emp?: Pick<Employee, "role" | "hr_level" | "admin_permissions"> | null
): Record<AdminPermissionKey, boolean> {
  if (!emp) return getDefaultPermissions("employee");
  if (emp.role === "admin") return getDefaultPermissions("admin");

  const defaults = getDefaultPermissions(emp.role, emp.hr_level);
  const overrides = (emp.admin_permissions || {}) as Partial<Record<AdminPermissionKey, boolean>>;
  const merged: Record<AdminPermissionKey, boolean> = { ...defaults };

  for (const meta of ADMIN_PERMISSION_LIST) {
    if (typeof overrides[meta.key] === "boolean") {
      // กฎเหล็ก: สิทธิ์ของ HR (เช่น เพิ่มพนักงานใหม่ / ดูเงินเดือน) ไม่อนุญาตให้แผนกอื่นที่ไม่ใช่ HR หรือ Admin
      if (meta.hrOrAdminOnly && emp.role !== "hr") {
        merged[meta.key] = false;
      } else {
        merged[meta.key] = Boolean(overrides[meta.key]);
      }
    }
  }

  merged.rbac_manage = false;
  merged.access_admin =
    merged.approvals_review ||
    merged.analytics_view ||
    merged.employees_create_edit ||
    merged.shifts_locations_manage ||
    merged.compliance_ats_manage ||
    merged.payroll_manage ||
    merged.company_system_settings;

  return merged;
}

export function isSupervisorOrManagerOrHr(role?: string | null): boolean {
  return (
    role === "supervisor" ||
    role === "manager" ||
    role === "hr" ||
    role === "admin"
  );
}
