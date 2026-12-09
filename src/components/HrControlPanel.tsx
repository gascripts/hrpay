"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LineIntegrationPanel } from "./LineIntegrationPanel";
import { WeeklyOffDaysPicker } from "./WeeklyOffDaysPicker";
import { resolveEmployeePermissions } from "@/lib/permissions";
import {
  Calendar,
  CheckCircle2,
  XCircle,
  Plus,
  Edit3,
  Trash2,
  Search,
  Smartphone,
  Hash,
  Upload,
  X,
  Sparkles,
  Camera,
  GitBranch,
  ArrowUp,
  ArrowDown,
  Save,
} from "lucide-react";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { app as firebaseApp } from "@/lib/firebase";
import {
  ApprovalStep,
  ApprovalWorkflow,
  AttendanceLog,
  Company,
  Department,
  EmpCodeConfig,
  Employee,
  EmployeeLocation,
  ExpenseClaim,
  GeofenceLocation,
  Holiday,
  LeaveRequest,
  OffsiteRequest,
  OvertimeRequest,
  Shift,
  ShiftSwapRequest,
} from "@/types/hr";
import { formatCurrency } from "@/lib/utils";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";
import { LocationPermissionsPanel } from "./LocationPermissionsPanel";
import { HrCompliancePanel } from "./HrCompliancePanel";
import { HrRecruitmentTab } from "./HrRecruitmentTab";
import { CompanySettingsPanel } from "./CompanySettingsPanel";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { ModalPortal } from "./ModalPortal";

interface Props {
  currentEmployee: Employee;
  employees: Employee[];
  companies?: Company[];
  departments: Department[];
  shifts: Shift[];
  locations: GeofenceLocation[];
  employeeLocations: EmployeeLocation[];
  holidays: Holiday[];
  leaveRequests: LeaveRequest[];
  overtimeRequests?: OvertimeRequest[];
  expenseClaims?: ExpenseClaim[];
  offsiteRequests?: OffsiteRequest[];
  shiftSwaps?: ShiftSwapRequest[];
  approvalWorkflows?: ApprovalWorkflow[];
  empCodeConfig?: EmpCodeConfig | null;
  attendanceLogs?: AttendanceLog[];
  externalSubTab?: string;
  onSubTabChange?: (sub: string) => void;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

type HrSubTab =
  | "company"
  | "employees"
  | "departments"
  | "shifts"
  | "locations"
  | "compliance"
  | "recruitment"
  | "approvals"
  | "workflows"
  | "holidays"
  | "line";

interface WorkflowStepDraft {
  step: number;
  approver_type: "direct_manager" | "role" | "employee";
  approver_role?: string;
  approver_id?: number | null;
  label: string;
}

const ROLE_LABELS: Record<string, string> = {
  manager: "หัวหน้างาน / ผู้จัดการ (Manager)",
  hr: "ฝ่ายบุคคล (HR)",
  admin: "ผู้ดูแลระบบ (Admin)",
};

const WORKFLOW_REQUEST_TYPES: Array<{
  type: "leave" | "ot" | "expense" | "offsite" | "shift_swap";
  title: string;
  defaultName: string;
  defaultSteps: WorkflowStepDraft[];
}> = [
  {
    type: "leave",
    title: "1. การลางาน / WFH",
    defaultName: "สายอนุมัติการลา (หัวหน้างาน -> HR)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล (HR)" },
    ],
  },
  {
    type: "ot",
    title: "2. โอที (OT)",
    defaultName: "สายอนุมัติโอที (หัวหน้างาน -> HR)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล (HR)" },
    ],
  },
  {
    type: "expense",
    title: "3. เบิกค่าใช้จ่าย",
    defaultName: "สายอนุมัติเบิกค่าใช้จ่าย (หัวหน้างาน -> HR)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล / บัญชี" },
    ],
  },
  {
    type: "offsite",
    title: "4. ออกนอกสถานที่ & เบี้ยเลี้ยง",
    defaultName: "สายอนุมัติออกนอกสถานที่ (หัวหน้างาน -> HR)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล (HR)" },
    ],
  },
  {
    type: "shift_swap",
    title: "5. ขอแลกกะงาน",
    defaultName: "สายอนุมัติแลกกะ (หัวหน้างาน / HR)",
    defaultSteps: [
      { step: 1, approver_type: "role", approver_role: "hr", label: "หัวหน้างาน / HR" },
    ],
  },
];

function parseCustomApprovalSteps(emp?: Employee | null): WorkflowStepDraft[] {
  if (!emp) return [];
  const raw = (emp as unknown as Record<string, unknown>).custom_approval_chain;
  if (!Array.isArray(raw)) return [];
  return raw.map((item: Record<string, unknown>, idx: number) => ({
    step: idx + 1,
    approver_type:
      (item.approver_type as "direct_manager" | "role" | "employee") || "role",
    approver_role: item.approver_role ? String(item.approver_role) : undefined,
    approver_id: item.approver_id ? Number(item.approver_id) : null,
    label: String(item.label || `ผู้อนุมัติขั้นที่ ${idx + 1}`),
  }));
}

export function HrControlPanel({
  currentEmployee,
  employees,
  companies = [],
  departments,
  shifts,
  locations,
  employeeLocations,
  holidays,
  leaveRequests,
  overtimeRequests = [],
  expenseClaims = [],
  offsiteRequests = [],
  shiftSwaps = [],
  approvalWorkflows = [],
  empCodeConfig,
  externalSubTab,
  onSubTabChange,
  onNotify,
  onRefresh,
}: Props) {
  const [internalSubTab, setInternalSubTab] = useState<HrSubTab>("company");
  const subTab = (externalSubTab as HrSubTab) || internalSubTab;
  const setSubTab = (next: HrSubTab) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };

  const myPerms = useMemo(
    () => resolveEmployeePermissions(currentEmployee),
    [currentEmployee]
  );
  const canViewSalary = myPerms.employees_view_salary;

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status !== "resigned"),
    [employees]
  );

  const hasLineLinked = (emp?: Employee | null) =>
    Boolean(
      emp &&
        String((emp as unknown as Record<string, unknown>).line_user_id || "").trim()
    );

  // ฟังก์ชันคำนวณสายอนุมัติจริงของพนักงานแต่ละคน
  const resolveEmployeeChainPreview = (
    targetEmp: Employee | undefined,
    overrideManagerId?: string,
    overrideCustomSteps?: WorkflowStepDraft[],
    requestType: "leave" | "ot" | "expense" | "offsite" | "shift_swap" = "leave"
  ) => {
    const customList =
      overrideCustomSteps !== undefined
        ? overrideCustomSteps
        : parseCustomApprovalSteps(targetEmp);
    const isCustom = customList.length > 0;

    const wfMeta =
      WORKFLOW_REQUEST_TYPES.find((w) => w.type === requestType) || WORKFLOW_REQUEST_TYPES[0];
    const wfRow = approvalWorkflows.find((w) => w.request_type === requestType);
    const orgSteps: WorkflowStepDraft[] =
      Array.isArray(wfRow?.steps_config) && wfRow.steps_config.length > 0
        ? (wfRow.steps_config as unknown as WorkflowStepDraft[])
        : wfMeta.defaultSteps;

    const sourceSteps = isCustom ? customList : orgSteps;
    const effectiveManagerId =
      overrideManagerId !== undefined
        ? overrideManagerId
          ? Number(overrideManagerId)
          : null
        : targetEmp?.manager_id
        ? Number(targetEmp.manager_id)
        : null;

    const resolved = sourceSteps.map((s, idx) => {
      if (s.approver_type === "direct_manager") {
        const mgr = effectiveManagerId
          ? employees.find((e) => Number(e.id) === effectiveManagerId)
          : undefined;
        if (mgr && Number(mgr.id) !== Number(targetEmp?.id || 0)) {
          return {
            step: idx + 1,
            title: mgr.full_name,
            subtitle: `หัวหน้างานโดยตรง (${mgr.emp_code})`,
            hasLine: hasLineLinked(mgr),
          };
        }
        const mgrRoleUsers = activeEmployees.filter((e) => e.role === "manager");
        return {
          step: idx + 1,
          title:
            mgrRoleUsers.length > 0
              ? mgrRoleUsers.map((u) => u.full_name).join(", ")
              : "ผู้ที่มีบทบาท Manager",
          subtitle: "หัวหน้างานโดยตรง (ยังไม่ระบุหัวหน้าตรง -> ส่งระดับ Manager)",
          hasLine: mgrRoleUsers.some(hasLineLinked),
        };
      }

      if (s.approver_type === "employee" && s.approver_id) {
        const person = employees.find((e) => Number(e.id) === Number(s.approver_id));
        return {
          step: idx + 1,
          title: person ? person.full_name : s.label || `พนักงาน #${s.approver_id}`,
          subtitle: person ? `${person.emp_code} • ${person.role.toUpperCase()}` : "ระบุตัวบุคคล",
          hasLine: hasLineLinked(person),
        };
      }

      const roleCode = s.approver_role || "hr";
      const roleUsers = activeEmployees.filter((e) => e.role === roleCode);
      return {
        step: idx + 1,
        title:
          roleUsers.length > 0
            ? roleUsers.map((u) => u.full_name).join(", ")
            : ROLE_LABELS[roleCode] || roleCode,
        subtitle: s.label || ROLE_LABELS[roleCode] || roleCode,
        hasLine: roleUsers.some(hasLineLinked),
      };
    });

    return { isCustom, steps: resolved };
  };

  // Helper calling /api/hr
  const callHrApi = async (
    action: string,
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<boolean> => {
    try {
      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, payload }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("ดำเนินการไม่สำเร็จ", data.error || "กรุณาตรวจสอบข้อมูล", "error");
        return false;
      }
      onNotify("สำเร็จ", successMsg, "success");
      await onRefresh();
      return true;
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
      return false;
    }
  };

  // ============================================================================
  // 1. EMPLOYEES (6 CATEGORIES FORM + MISSING PROFILE PHOTO DETECTION)
  // ============================================================================
  const [empSearch, setEmpSearch] = useState("");
  const [empDeptFilter, setEmpDeptFilter] = useState("all");
  const [onlyMissingPhoto, setOnlyMissingPhoto] = useState(false);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<number | null>(null);
  const [empFormSection, setEmpFormSection] = useState<number>(1);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const employeesWithoutPhoto = useMemo(() => {
    return employees.filter((e) => {
      const raw = e as unknown as Record<string, unknown>;
      const url = String(raw.profile_photo_url || raw.avatar_url || "").trim();
      return !url;
    });
  }, [employees]);

  const generateNextEmpCode = () => {
    const pattern = empCodeConfig?.pattern || "EMP-{SEQ}";
    const digits = Number(empCodeConfig?.seq_digits || 4);
    const seq = Number(empCodeConfig?.next_seq || employees.length + 1);
    const padded = String(seq).padStart(digits, "0");
    return pattern
      .replace("{YYYY}", String(new Date().getFullYear()))
      .replace("{MM}", String(new Date().getMonth() + 1).padStart(2, "0"))
      .replace("{SEQ}", padded);
  };

  const emptyEmpForm = () => ({
    empCode: generateNextEmpCode(),
    fullName: "",
    nickname: "",
    email: "",
    phone: "",
    nationalId: "",
    birthDate: "",
    gender: "ไม่ระบุ",
    address: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    profilePhotoUrl: "",
    role: "employee",
    hrLevel: "officer",
    companyId: companies[0]?.id ? String(companies[0].id) : "1",
    departmentId: departments[0]?.id ? String(departments[0].id) : "",
    position: "",
    managerId: "",
    hireDate: new Date().toISOString().slice(0, 10),
    employmentStatus: "active",
    probationDays: "119",
    payCycle: "monthly",
    baseSalary: "25000",
    hourlyRate: "150",
    positionAllowance: "0",
    weeklyOffDays: "เสาร์-อาทิตย์",
    shiftId: shifts[0]?.id ? String(shifts[0].id) : "",
    verificationMode: "inherit",
    allowFingerprint: true,
    devicePolicy: "inherit",
    workLocationName: locations[0]?.name || "สำนักงานใหญ่",
    attendanceChannel: "mobile_gps",
    pinCode: "123456",
    resetDevice: false,
    annualLeaveQuota: "10",
    sickLeaveQuota: "30",
    personalLeaveQuota: "6",
    accumulatedHolidayQuota: "3",
    specialLeaveQuota: "2",
    bankName: "ธนาคารกสิกรไทย",
    bankAccountNo: "",
    ssoNumber: "",
    taxAllowanceAmount: "60000",
    skills: "",
    education: "",
    attachmentNotes: "",
    useCustomApproval: false,
    customApprovalChain: [] as WorkflowStepDraft[],
  });

  const [empForm, setEmpForm] = useState(emptyEmpForm);

  const openNewEmployeeModal = () => {
    setEditingEmpId(null);
    setEmpForm(emptyEmpForm());
    setEmpFormSection(1);
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp: Employee) => {
    const raw = emp as unknown as Record<string, unknown>;
    const existingCustomChain = parseCustomApprovalSteps(emp);
    setEditingEmpId(emp.id);
    setEmpForm({
      empCode: emp.emp_code || "",
      fullName: emp.full_name || "",
      nickname: emp.nickname || "",
      email: emp.email || "",
      phone: emp.phone || "",
      nationalId: String(raw.national_id || ""),
      birthDate: raw.birth_date ? String(raw.birth_date).slice(0, 10) : "",
      gender: String(raw.gender || "ไม่ระบุ"),
      address: emp.address || "",
      emergencyContactName: emp.emergency_contact_name || "",
      emergencyContactPhone: emp.emergency_contact_phone || "",
      profilePhotoUrl: String(raw.profile_photo_url || ""),
      role: emp.role || "employee",
      hrLevel: String(raw.hr_level || "officer"),
      companyId: emp.company_id ? String(emp.company_id) : companies[0]?.id ? String(companies[0].id) : "1",
      departmentId: emp.department_id ? String(emp.department_id) : "",
      position: emp.position || "",
      managerId: raw.manager_id ? String(raw.manager_id) : "",
      hireDate: emp.hire_date ? String(emp.hire_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
      employmentStatus: String(raw.employment_status || "active"),
      probationDays: String(raw.probation_days || 119),
      payCycle: String(raw.pay_cycle || "monthly"),
      baseSalary: String(emp.base_salary ?? 25000),
      hourlyRate: String(emp.hourly_rate ?? 150),
      positionAllowance: String(emp.position_allowance ?? 0),
      weeklyOffDays: String(raw.weekly_off_days || "เสาร์-อาทิตย์"),
      shiftId: emp.shift_id ? String(emp.shift_id) : "",
      verificationMode: emp.verification_mode || "inherit",
      allowFingerprint: emp.allow_fingerprint !== false,
      devicePolicy: emp.device_policy || "inherit",
      workLocationName: String(raw.work_location_name || ""),
      attendanceChannel: String(raw.attendance_channel || "mobile_gps"),
      pinCode: String(raw.pin_code || "123456"),
      resetDevice: false,
      annualLeaveQuota: String(emp.annual_leave_quota ?? 10),
      sickLeaveQuota: String(emp.sick_leave_quota ?? 30),
      personalLeaveQuota: String(emp.personal_leave_quota ?? 6),
      accumulatedHolidayQuota: String(raw.accumulated_holiday_quota ?? 3),
      specialLeaveQuota: String(raw.special_leave_quota ?? 2),
      bankName: emp.bank_name || "",
      bankAccountNo: emp.bank_account_no || "",
      ssoNumber: emp.sso_number || "",
      taxAllowanceAmount: String(raw.tax_allowance_amount ?? 60000),
      skills: String(raw.skills || ""),
      education: String(raw.education || ""),
      attachmentNotes: String(raw.attachment_notes || ""),
      useCustomApproval: existingCustomChain.length > 0,
      customApprovalChain: existingCustomChain,
    });
    setEmpFormSection(1);
    setEmpModalOpen(true);
  };

  const handleProfilePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    try {
      const storage = getStorage(firebaseApp);
      const storageRef = ref(storage, `employee-profiles/${Date.now()}-${file.name}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setEmpForm((prev) => ({ ...prev, profilePhotoUrl: url }));
      onNotify("อัปโหลดรูปโปรไฟล์สำเร็จ", "บันทึกรูปขึ้นระบบเรียบร้อย", "success");
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        setEmpForm((prev) => ({ ...prev, profilePhotoUrl: String(reader.result || "") }));
        onNotify("แนบรูปโปรไฟล์สำเร็จ", "พร้อมกดบันทึกข้อมูลพนักงาน", "info");
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedChain = empForm.useCustomApproval
      ? empForm.customApprovalChain.map((s, idx) => ({
          step: idx + 1,
          approver_type: s.approver_type,
          ...(s.approver_type === "role" ? { approver_role: s.approver_role || "hr" } : {}),
          ...(s.approver_type === "employee" ? { approver_id: Number(s.approver_id) } : {}),
          label: s.label.trim() || `ผู้อนุมัติขั้นที่ ${idx + 1}`,
        }))
      : [];

    const payloadToSave: Record<string, unknown> = {
      ...empForm,
      actorRole: currentEmployee.role,
      id: editingEmpId || undefined,
      customApprovalChain: cleanedChain,
      incrementCodeSeq: !editingEmpId,
    };
    // ป้องกันการทับเงินเดือนเดิมกรณีเจ้าหน้าที่/หัวหน้า HR แก้ไขข้อมูลพนักงานโดยไม่มีสิทธิ์ดูเงินเดือน
    if (editingEmpId && !canViewSalary) {
      delete payloadToSave.baseSalary;
      delete payloadToSave.hourlyRate;
      delete payloadToSave.positionAllowance;
    }

    const ok = await callHrApi(
      "upsert_employee",
      payloadToSave,
      editingEmpId
        ? `อัปเดตข้อมูลและสายอนุมัติของ "${empForm.fullName}" เรียบร้อย`
        : `เพิ่มพนักงานใหม่ "${empForm.fullName}" และตั้งค่าสายอนุมัติเรียบร้อย`
    );
    if (ok) {
      setEmpModalOpen(false);
    }
  };

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter((e) => {
      const raw = e as unknown as Record<string, unknown>;
      const hasPhoto = Boolean(String(raw.profile_photo_url || raw.avatar_url || "").trim());
      if (onlyMissingPhoto && hasPhoto) return false;
      if (empDeptFilter !== "all" && String(e.department_id) !== empDeptFilter) return false;
      if (!q) return true;
      return (
        e.full_name.toLowerCase().includes(q) ||
        e.emp_code.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        (e.position || "").toLowerCase().includes(q)
      );
    });
  }, [employees, empSearch, empDeptFilter, onlyMissingPhoto]);

  // ============================================================================
  // 2. DEPARTMENTS
  // ============================================================================
  const [editingDeptId, setEditingDeptId] = useState<number | null>(null);
  const [deptForm, setDeptForm] = useState({
    name: "",
    code: "",
    parentId: "",
    subCode: "",
    defaultShiftId: shifts[0]?.id ? String(shifts[0].id) : "",
    verificationMode: "both",
    devicePolicy: "strict",
  });

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await callHrApi(
      "upsert_department",
      { ...deptForm, id: editingDeptId || undefined },
      editingDeptId ? `อัปเดตแผนก "${deptForm.name}" เรียบร้อย` : `เพิ่มแผนก "${deptForm.name}" เรียบร้อย`
    );
    if (ok) {
      setEditingDeptId(null);
      setDeptForm({
        name: "",
        code: "",
        parentId: "",
        subCode: "",
        defaultShiftId: shifts[0]?.id ? String(shifts[0].id) : "",
        verificationMode: "both",
        devicePolicy: "strict",
      });
    }
  };

  // ============================================================================
  // 3. SHIFTS
  // ============================================================================
  const [editingShiftId, setEditingShiftId] = useState<number | null>(null);
  const [shiftForm, setShiftForm] = useState({
    name: "",
    code: "",
    shiftType: "morning",
    startTime: "08:30",
    endTime: "17:30",
    graceMinutes: "15",
    earlyLeaveAlertMinutes: "15",
    shiftAllowance: "0",
    isNoShift: false,
    breakMode: "fixed",
    breakStartTime: "12:00",
    breakEndTime: "13:00",
    breakMinutes: "60",
    workPeriods: "08:30-12:00, 13:00-17:30",
  });

  const [assignShiftForm, setAssignShiftForm] = useState({
    targetType: "employee" as "employee" | "department" | "all",
    employeeId: employees[0]?.id ? String(employees[0].id) : "",
    departmentId: departments[0]?.id ? String(departments[0].id) : "",
    shiftId: shifts[0]?.id ? String(shifts[0].id) : "",
  });

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await callHrApi(
      "upsert_shift",
      { ...shiftForm, id: editingShiftId || undefined },
      editingShiftId ? `อัปเดตกะ "${shiftForm.name}" เรียบร้อย` : `สร้างกะ "${shiftForm.name}" เรียบร้อย`
    );
    if (ok) {
      setEditingShiftId(null);
      setShiftForm({
        name: "",
        code: "",
        shiftType: "morning",
        startTime: "08:30",
        endTime: "17:30",
        graceMinutes: "15",
        earlyLeaveAlertMinutes: "15",
        shiftAllowance: "0",
        isNoShift: false,
        breakMode: "fixed",
        breakStartTime: "12:00",
        breakEndTime: "13:00",
        breakMinutes: "60",
        workPeriods: "08:30-12:00, 13:00-17:30",
      });
    }
  };

  // ============================================================================
  // 4. APPROVALS + INLINE APPROVAL CHAIN VIEWER & EDITOR
  // ============================================================================
  const approvalChainPanelRef = useRef<HTMLDivElement | null>(null);
  const [chainInspectorEmpId, setChainInspectorEmpId] = useState<string>("");
  const [chainEditorOpen, setChainEditorOpen] = useState(false);
  const [chainEditorMode, setChainEditorMode] = useState<"employee" | "org">("employee");
  const [empChainManagerId, setEmpChainManagerId] = useState<string>("");
  const [empChainUseCustom, setEmpChainUseCustom] = useState(false);
  const [empChainSteps, setEmpChainSteps] = useState<WorkflowStepDraft[]>([
    { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
  ]);
  const [savingEmpChain, setSavingEmpChain] = useState(false);

  // Organization workflow editor state
  const [orgWfType, setOrgWfType] = useState<"leave" | "ot" | "expense" | "offsite" | "shift_swap">("leave");
  const [orgWfName, setOrgWfName] = useState("");
  const [orgWfSteps, setOrgWfSteps] = useState<WorkflowStepDraft[]>([
    { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
  ]);
  const [savingOrgWf, setSavingOrgWf] = useState(false);

  useEffect(() => {
    if (!chainInspectorEmpId && activeEmployees.length > 0) {
      setChainInspectorEmpId(String(activeEmployees[0].id));
    }
  }, [chainInspectorEmpId, activeEmployees]);

  const inspectedEmployee = useMemo(
    () => employees.find((e) => Number(e.id) === Number(chainInspectorEmpId)),
    [employees, chainInspectorEmpId]
  );

  useEffect(() => {
    if (!inspectedEmployee) return;
    setEmpChainManagerId(inspectedEmployee.manager_id ? String(inspectedEmployee.manager_id) : "");
    const existing = parseCustomApprovalSteps(inspectedEmployee);
    setEmpChainUseCustom(existing.length > 0);
    setEmpChainSteps(
      existing.length > 0
        ? existing
        : [{ step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" }]
    );
  }, [inspectedEmployee]);

  useEffect(() => {
    const meta =
      WORKFLOW_REQUEST_TYPES.find((r) => r.type === orgWfType) || WORKFLOW_REQUEST_TYPES[0];
    const existing = approvalWorkflows.find((w) => w.request_type === orgWfType);
    if (existing) {
      setOrgWfName(existing.name || meta.defaultName);
      const raw = existing.steps_config as unknown as WorkflowStepDraft[];
      if (Array.isArray(raw) && raw.length > 0) {
        setOrgWfSteps(
          raw.map((s, idx) => ({
            step: idx + 1,
            approver_type: s.approver_type || "role",
            approver_role: s.approver_role || "hr",
            approver_id: s.approver_id ? Number(s.approver_id) : null,
            label: s.label || `ผู้อนุมัติขั้นที่ ${idx + 1}`,
          }))
        );
        return;
      }
    }
    setOrgWfName(meta.defaultName);
    setOrgWfSteps(meta.defaultSteps.map((s, idx) => ({ ...s, step: idx + 1 })));
  }, [orgWfType, approvalWorkflows]);

  const openInspectorForEmployee = (empId: number, openEdit = true) => {
    setChainInspectorEmpId(String(empId));
    setChainEditorMode("employee");
    setChainEditorOpen(openEdit);
    setTimeout(() => {
      approvalChainPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const handleSaveEmployeeApprovalChain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedEmployee) return;
    if (empChainUseCustom && empChainSteps.some((s) => s.approver_type === "employee" && !s.approver_id)) {
      onNotify("ข้อมูลไม่ครบ", "กรุณาเลือกชื่อพนักงานผู้อนุมัติให้ครบทุกขั้น", "warning");
      return;
    }
    setSavingEmpChain(true);
    try {
      const cleaned = empChainUseCustom
        ? empChainSteps.map((s, idx) => ({
            step: idx + 1,
            approver_type: s.approver_type,
            ...(s.approver_type === "role" ? { approver_role: s.approver_role || "hr" } : {}),
            ...(s.approver_type === "employee" ? { approver_id: Number(s.approver_id) } : {}),
            label: s.label.trim() || `ผู้อนุมัติขั้นที่ ${idx + 1}`,
          }))
        : [];

      const ok = await callHrApi(
        "update_employee_approval_chain",
        {
          employeeId: inspectedEmployee.id,
          managerId: empChainManagerId ? Number(empChainManagerId) : null,
          customApprovalChain: cleaned,
        },
        `บันทึกสายอนุมัติของ ${inspectedEmployee.full_name} เรียบร้อยแล้ว`
      );
      if (ok) {
        setChainEditorOpen(false);
      }
    } finally {
      setSavingEmpChain(false);
    }
  };

  const handleSaveOrgWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (orgWfSteps.some((s) => s.approver_type === "employee" && !s.approver_id)) {
      onNotify("ข้อมูลไม่ครบ", "กรุณาเลือกชื่อพนักงานผู้อนุมัติให้ครบทุกขั้น", "warning");
      return;
    }
    setSavingOrgWf(true);
    try {
      const cleaned = orgWfSteps.map((s, idx) => ({
        step: idx + 1,
        approver_type: s.approver_type,
        ...(s.approver_type === "role" ? { approver_role: s.approver_role || "hr" } : {}),
        ...(s.approver_type === "employee" ? { approver_id: Number(s.approver_id) } : {}),
        label: s.label.trim() || `ผู้อนุมัติขั้นที่ ${idx + 1}`,
      }));
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_workflow",
          payload: {
            requestType: orgWfType,
            name: orgWfName.trim() || "สายอนุมัติมาตรฐาน",
            stepsConfig: cleaned,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("บันทึกไม่สำเร็จ", data.error || "กรุณาลองใหม่", "error");
        return;
      }
      onNotify(
        "บันทึกสายอนุมัติเรียบร้อย ✓",
        `อัปเดต "${orgWfName.trim()}" (${cleaned.length} ขั้นตอน) แล้ว`,
        "success"
      );
      await onRefresh();
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setSavingOrgWf(false);
    }
  };

  const handleReviewRequest = async (
    action: string,
    id: number,
    status: "approved" | "rejected"
  ) => {
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          payload: { id, status, reviewerId: currentEmployee.id, approvedBy: currentEmployee.full_name },
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onNotify(
          status === "approved" ? "อนุมัติคำขอเรียบร้อย ✓" : "ปฏิเสธคำขอแล้ว",
          "อัปเดตสถานะในระบบเรียบร้อย",
          status === "approved" ? "success" : "warning"
        );
        await onRefresh();
      } else {
        onNotify("ดำเนินการไม่สำเร็จ", data.error || "กรุณาลองใหม่", "error");
      }
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    }
  };

  // ============================================================================
  // 4.5 HR ASSIGN OT / EXTRA SHIFT
  // ============================================================================
  const [otTargetType, setOtTargetType] = useState<"employee" | "department">("employee");
  const [otEmployeeId, setOtEmployeeId] = useState<string>("");
  const [otDepartmentId, setOtDepartmentId] = useState<string>("");
  const [otDate, setOtDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [otStartTime, setOtStartTime] = useState<string>("17:30");
  const [otEndTime, setOtEndTime] = useState<string>("20:30");
  const [otReason, setOtReason] = useState<string>("ทำงานล่วงเวลา / เข้ากะเพิ่ม");
  const [savingOt, setSavingOt] = useState(false);

  const handleAssignOt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOt(true);
    try {
      const res = await fetch("/api/overtime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_ot",
          employeeId: otTargetType === "employee" ? Number(otEmployeeId) : null,
          departmentId: otTargetType === "department" ? Number(otDepartmentId) : null,
          otDate,
          startTime: otStartTime,
          endTime: otEndTime,
          reason: otReason,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("กำหนด OT ไม่สำเร็จ", data.error || "กรุณาตรวจสอบข้อมูลอีกครั้ง", "error");
        return;
      }
      onNotify(
        "กำหนด OT / กะเพิ่มสำเร็จ 🌙",
        "ปุ่มเช็คอินโอทีจะแสดงให้พนักงานทันทีหลังเลิกงานปกติ",
        "success"
      );
      await onRefresh();
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setSavingOt(false);
    }
  };

  // ============================================================================
  // 5. HOLIDAYS & EMP CODE CONFIG
  // ============================================================================
  const [holidayForm, setHolidayForm] = useState({
    holidayDate: new Date().toISOString().slice(0, 10),
    name: "",
    holidayType: "company",
    isPaid: true,
  });

  const [codeForm, setCodeForm] = useState({
    pattern: empCodeConfig?.pattern || "EMP-{SEQ}",
    seqDigits: String(empCodeConfig?.seq_digits || 4),
    nextSeq: String(empCodeConfig?.next_seq || employees.length + 1),
  });

  // Helper UI สำหรับสร้างตัวแก้ไขลำดับขั้นอนุมัติ (1 ขั้น หรือหลายขั้นได้อิสระ)
  const renderStepBuilder = (
    stepsList: WorkflowStepDraft[],
    setStepsList: React.Dispatch<React.SetStateAction<WorkflowStepDraft[]>>,
    excludeEmployeeId?: number | null
  ) => {
    const normalize = (arr: WorkflowStepDraft[]) =>
      arr.map((it, i) => ({ ...it, step: i + 1 }));

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>
            จำนวนขั้นอนุมัติปัจจุบัน: <strong className="text-indigo-700">{stepsList.length} ขั้น</strong>{" "}
            {stepsList.length === 1 ? "(อนุมัติขั้นเดียวจบ)" : `(อนุมัติเรียงตามลำดับ 1 → ${stepsList.length})`}
          </span>
          {stepsList.length > 1 && (
            <button
              type="button"
              onClick={() => setStepsList(normalize([stepsList[0]]))}
              className="rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1 font-extrabold"
            >
              ตั้งเป็น 1 ขั้นจบ
            </button>
          )}
        </div>

        {stepsList.map((s, idx) => (
          <div
            key={`wf-step-${idx}`}
            className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center">
                  {idx + 1}
                </span>
                <span className="font-extrabold text-slate-900">
                  ผู้อนุมัติลำดับที่ {idx + 1}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => {
                    const copy = [...stepsList];
                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                    setStepsList(normalize(copy));
                  }}
                  className="p-1 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30"
                  title="เลื่อนขึ้น"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === stepsList.length - 1}
                  onClick={() => {
                    const copy = [...stepsList];
                    [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                    setStepsList(normalize(copy));
                  }}
                  className="p-1 rounded-lg bg-slate-100 text-slate-600 disabled:opacity-30"
                  title="เลื่อนลง"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                {stepsList.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setStepsList(normalize(stepsList.filter((_, i) => i !== idx)))
                    }
                    className="p-1 rounded-lg bg-rose-50 text-rose-600 ml-1"
                    title="ลบขั้นตอนนี้"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-bold text-slate-500">ประเภทผู้อนุมัติ</label>
                <select
                  value={s.approver_type}
                  onChange={(e) => {
                    const nextType = e.target.value as
                      | "direct_manager"
                      | "role"
                      | "employee";
                    setStepsList(
                      normalize(
                        stepsList.map((item, i) => {
                          if (i !== idx) return item;
                          if (nextType === "direct_manager") {
                            return {
                              ...item,
                              approver_type: "direct_manager",
                              approver_role: undefined,
                              approver_id: null,
                              label: "หัวหน้างานโดยตรง",
                            };
                          }
                          if (nextType === "employee") {
                            const candidate = activeEmployees.find(
                              (emp) => Number(emp.id) !== Number(excludeEmployeeId || 0)
                            );
                            return {
                              ...item,
                              approver_type: "employee",
                              approver_role: undefined,
                              approver_id: candidate ? Number(candidate.id) : null,
                              label: candidate ? candidate.full_name : "ผู้อนุมัติที่กำหนด",
                            };
                          }
                          return {
                            ...item,
                            approver_type: "role",
                            approver_role: "hr",
                            approver_id: null,
                            label: "ฝ่ายบุคคล (HR)",
                          };
                        })
                      )
                    );
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-bold"
                >
                  <option value="direct_manager">หัวหน้างานโดยตรง</option>
                  <option value="role">ตามบทบาท (Role)</option>
                  <option value="employee">ระบุชื่อบุคคล</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500">เลือกผู้อนุมัติ</label>
                {s.approver_type === "direct_manager" && (
                  <div className="mt-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-emerald-800 font-bold">
                    ดึงจากหัวหน้าของพนักงาน
                  </div>
                )}
                {s.approver_type === "role" && (
                  <select
                    value={s.approver_role || "hr"}
                    onChange={(e) => {
                      const r = e.target.value;
                      setStepsList(
                        normalize(
                          stepsList.map((item, i) =>
                            i === idx
                              ? { ...item, approver_role: r, label: ROLE_LABELS[r] || r }
                              : item
                          )
                        )
                      );
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-bold"
                  >
                    <option value="manager">หัวหน้างาน (Manager)</option>
                    <option value="hr">ฝ่ายบุคคล (HR)</option>
                    <option value="admin">ผู้ดูแลระบบ (Admin)</option>
                  </select>
                )}
                {s.approver_type === "employee" && (
                  <select
                    value={s.approver_id || ""}
                    onChange={(e) => {
                      const empId = Number(e.target.value);
                      const target = activeEmployees.find((emp) => Number(emp.id) === empId);
                      setStepsList(
                        normalize(
                          stepsList.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  approver_id: empId,
                                  label: target ? target.full_name : item.label,
                                }
                              : item
                          )
                        )
                      );
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-bold"
                  >
                    <option value="">-- เลือกผู้อนุมัติ --</option>
                    {activeEmployees
                      .filter((emp) => Number(emp.id) !== Number(excludeEmployeeId || 0))
                      .map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.emp_code} - {emp.full_name} ({emp.role.toUpperCase()})
                        </option>
                      ))}
                  </select>
                )}
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500">ชื่อแสดงในสายอนุมัติ</label>
                <input
                  value={s.label}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStepsList(
                      normalize(
                        stepsList.map((item, i) =>
                          i === idx ? { ...item, label: val } : item
                        )
                      )
                    );
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2"
                />
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            setStepsList(
              normalize([
                ...stepsList,
                {
                  step: stepsList.length + 1,
                  approver_type: "role",
                  approver_role: "hr",
                  approver_id: null,
                  label: "ฝ่ายบุคคล (HR)",
                },
              ])
            )
          }
          className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3.5 py-1.5 font-extrabold"
        >
          <Plus className="w-3.5 h-3.5" />
          เพิ่มขั้นผู้อนุมัติ
        </button>
      </div>
    );
  };

  const inspectedChainPreview = useMemo(
    () =>
      resolveEmployeeChainPreview(
        inspectedEmployee,
        empChainManagerId,
        empChainUseCustom ? empChainSteps : []
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inspectedEmployee, empChainManagerId, empChainUseCustom, empChainSteps, employees, approvalWorkflows]
  );

  const modalChainPreview = useMemo(() => {
    const tempEmp = editingEmpId
      ? employees.find((e) => Number(e.id) === Number(editingEmpId))
      : undefined;
    return resolveEmployeeChainPreview(
      tempEmp,
      empForm.managerId,
      empForm.useCustomApproval ? empForm.customApprovalChain : []
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingEmpId, empForm.managerId, empForm.useCustomApproval, empForm.customApprovalChain, employees, approvalWorkflows]);

  return (
    <div className="space-y-6">
      {/* ===================================================================== */}
      {/* SUB-TAB 0: COMPANY INFO & MULTI-BRANCH SETTINGS                       */}
      {/* ===================================================================== */}
      {subTab === "company" && (
        <CompanySettingsPanel
          companies={companies}
          employees={employees}
          onNotify={onNotify}
          onRefresh={onRefresh}
        />
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 1: EMPLOYEES (ALL WITH AVATARS & MISSING PHOTO ALERT)         */}
      {/* ===================================================================== */}
      {subTab === "employees" && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          {employeesWithoutPhoto.length > 0 && (
            <div className="rounded-3xl bg-amber-50 border border-amber-300 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-extrabold text-amber-950 text-sm">
                    แจ้งเตือน HR: มีพนักงาน {employeesWithoutPhoto.length} คน ที่ยังไม่ได้อัปโหลดรูปโปรไฟล์
                  </p>
                  <p className="text-amber-800 mt-0.5">
                    กรุณาอัปโหลดรูปโปรไฟล์พนักงานเพื่อให้แสดงบนแถบเมนูและทุกรายชื่อในระบบ:{" "}
                    <strong>
                      {employeesWithoutPhoto
                        .slice(0, 4)
                        .map((e) => e.full_name)
                        .join(", ")}
                      {employeesWithoutPhoto.length > 4 ? ` และอีก ${employeesWithoutPhoto.length - 4} คน` : ""}
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOnlyMissingPhoto((v) => !v)}
                className={`rounded-full px-4 py-2 font-extrabold transition ${
                  onlyMissingPhoto
                    ? "bg-amber-900 text-white"
                    : "bg-amber-500 hover:bg-amber-600 text-white shadow"
                }`}
              >
                {onlyMissingPhoto
                  ? "แสดงพนักงานทั้งหมด"
                  : `กรองเฉพาะคนที่ยังไม่มีรูป (${employeesWithoutPhoto.length})`}
              </button>
            </div>
          )}

          <div className="glass-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  placeholder="ค้นหาชื่อ, รหัสพนักงาน, อีเมล, ตำแหน่ง..."
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  className="w-full border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-xs"
                />
              </div>
              <select
                value={empDeptFilter}
                onChange={(e) => setEmpDeptFilter(e.target.value)}
                className="border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold"
              >
                <option value="all">ทุกแผนก ({employees.length})</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={openNewEmployeeModal}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white px-5 py-2.5 text-xs font-extrabold shadow-lg"
            >
              <Plus className="w-4 h-4" /> เพิ่มพนักงานใหม่ (ครบ 6 หมวด)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredEmployees.map((emp) => {
              const raw = emp as unknown as Record<string, unknown>;
              const hasPhoto = Boolean(String(raw.profile_photo_url || raw.avatar_url || "").trim());
              const chainInfo = resolveEmployeeChainPreview(emp);
              return (
                <div
                  key={emp.id}
                  className="glass-card p-5 flex flex-col justify-between gap-4 hover:shadow-xl transition-shadow"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <EmployeeAvatar employee={emp} size="lg" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-extrabold text-indigo-600">
                            {emp.emp_code}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                            {emp.role}
                          </span>
                          {!hasPhoto && (
                            <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[9px] font-bold">
                              ยังไม่มีรูป
                            </span>
                          )}
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-sm mt-0.5 leading-tight">
                          <EmployeeNameDisplay employee={emp} />
                        </h4>
                        <p className="text-xs text-slate-500 truncate">
                          {emp.position || "-"} • {emp.department_name || "ไม่ระบุแผนก"}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50/90 rounded-2xl p-3">
                    <div>
                      <p className="text-slate-400">กะการทำงาน</p>
                      <p className="font-bold text-slate-800 truncate">{emp.shift_name || "มาตรฐาน"}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">ฐานเงินเดือน</p>
                      <p className="font-extrabold text-emerald-700 tabular-nums">
                        {canViewSalary ? formatCurrency(emp.base_salary || 0) : "•••••• (ปกปิด)"}
                      </p>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-slate-200/70">
                      <p className="text-slate-400">
                        สายอนุมัติ ({chainInfo.isCustom ? "ตั้งค่าเฉพาะคน" : "มาตรฐานองค์กร"})
                      </p>
                      <p className="font-bold text-indigo-700 truncate">
                        {chainInfo.steps.map((s) => `${s.step}. ${s.title}`).join(" → ")}
                      </p>
                    </div>
                    <div className="col-span-2 flex items-center gap-1.5 text-slate-600 pt-1 border-t border-slate-200/70">
                      <Smartphone className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">
                        เบอร์โทร: <strong>{emp.phone || "-"}</strong> • เครื่องหลัก:{" "}
                        <strong>{emp.registered_device_name || "ยังไม่ผูก"}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openEditEmployeeModal(emp)}
                      className="flex-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white py-2 px-3 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {hasPhoto ? "แก้ไขข้อมูล (6 หมวด)" : "อัปโหลดรูป & แก้ไขข้อมูล"}
                    </button>
                    {emp.registered_device_id && (
                      <button
                        type="button"
                        onClick={() =>
                          callHrApi(
                            "upsert_employee",
                            { id: emp.id, resetDevice: true },
                            `รีเซ็ตเครื่องหลักของ ${emp.full_name} เรียบร้อย`
                          )
                        }
                        title="ปลดล็อกเครื่องที่ลงทะเบียนไว้"
                        className="rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 py-2 px-3 text-xs font-bold"
                      >
                        รีเซ็ตเครื่อง
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: DEPARTMENTS                                                */}
      {/* ===================================================================== */}
      {subTab === "departments" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveDepartment} className="lg:col-span-5 glass-card p-6 space-y-3.5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-800 text-sm">
                {editingDeptId ? "แก้ไขข้อมูลแผนก" : "สร้างแผนก / ฝ่ายงานใหม่"}
              </h3>
              {editingDeptId && (
                <button
                  type="button"
                  onClick={() => setEditingDeptId(null)}
                  className="rounded-full bg-slate-100 px-3 py-1 font-bold"
                >
                  + สร้างใหม่
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                placeholder="ชื่อแผนก (เช่น ฝ่ายขาย / IT)"
                value={deptForm.name}
                onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                className="border border-slate-200 bg-white px-3.5 py-2.5 font-bold"
              />
              <input
                required
                placeholder="รหัสแผนก (เช่น MKT)"
                value={deptForm.code}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                className="border border-slate-200 bg-white px-3.5 py-2.5 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-slate-600">อยู่ภายใต้แผนกหลัก (ถ้ามี)</label>
                <select
                  value={deptForm.parentId}
                  onChange={(e) => setDeptForm({ ...deptForm, parentId: e.target.value })}
                  className="mt-1 w-full border border-slate-200 bg-white px-3 py-2"
                >
                  <option value="">-- เป็นแผนกหลัก --</option>
                  {departments
                    .filter((d) => d.id !== editingDeptId)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600">รหัสแผนกย่อย (Sub-code)</label>
                <input
                  placeholder="เช่น 01"
                  value={deptForm.subCode}
                  onChange={(e) => setDeptForm({ ...deptForm, subCode: e.target.value })}
                  className="mt-1 w-full border border-slate-200 bg-white px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-600">กะการทำงานเริ่มต้นของแผนก</label>
              <select
                value={deptForm.defaultShiftId}
                onChange={(e) => setDeptForm({ ...deptForm, defaultShiftId: e.target.value })}
                className="mt-1 w-full border border-slate-200 bg-white px-3 py-2.5 font-bold"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.start_time} - {s.end_time})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-slate-600">การตรวจยืนยันลงเวลา</label>
                <select
                  value={deptForm.verificationMode}
                  onChange={(e) => setDeptForm({ ...deptForm, verificationMode: e.target.value })}
                  className="mt-1 w-full border border-slate-200 bg-white px-3 py-2"
                >
                  <option value="both">📸 รูปถ่าย + 📍 GPS</option>
                  <option value="biometric_gps">👆 สแกนนิ้ว + 📍 GPS</option>
                  <option value="photo_or_biometric_gps">📸 รูปถ่าย+GPS หรือ 👆 สแกนนิ้ว+GPS (2 แถบ)</option>
                  <option value="gps">📍 GPS เท่านั้น</option>
                  <option value="photo">📸 รูปถ่ายเท่านั้น</option>
                  <option value="biometric">👆 สแกนนิ้วเท่านั้น</option>
                  <option value="none">✨ อิสระ</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600">นโยบายอุปกรณ์</label>
                <select
                  value={deptForm.devicePolicy}
                  onChange={(e) => setDeptForm({ ...deptForm, devicePolicy: e.target.value })}
                  className="mt-1 w-full border border-slate-200 bg-white px-3 py-2"
                >
                  <option value="strict">🔒 เครื่องเดิมเท่านั้น</option>
                  <option value="warn">⚠️ แจ้งเตือนเครื่องใหม่</option>
                  <option value="any">📱 ได้ทุกเครื่อง</option>
                </select>
              </div>
            </div>

            <button type="submit" className="w-full rounded-full bg-indigo-600 text-white py-3 font-extrabold shadow">
              {editingDeptId ? "บันทึกการแก้ไขแผนก" : "เพิ่มแผนกใหม่"}
            </button>
          </form>

          <div className="lg:col-span-7 glass-card p-6 space-y-3 text-xs">
            <h3 className="font-extrabold text-slate-800 text-sm">โครงสร้างแผนกทั้งหมด ({departments.length})</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {departments.map((d) => {
                const members = employees.filter((e) => e.department_id === d.id);
                return (
                  <div
                    key={d.id}
                    className="rounded-3xl border border-slate-200 bg-white p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full">
                          {d.code}
                          {d.sub_code ? `/${d.sub_code}` : ""}
                        </span>
                        <h4 className="font-extrabold text-slate-900 text-sm mt-1">
                          {d.parent_name ? `${d.parent_name} → ` : ""}
                          {d.name}
                        </h4>
                        <p className="text-slate-500 mt-0.5">
                          สมาชิก {members.length} คน • ตรวจยืนยัน: {d.verification_mode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDeptId(d.id);
                          setDeptForm({
                            name: d.name,
                            code: d.code,
                            parentId: d.parent_id ? String(d.parent_id) : "",
                            subCode: d.sub_code || "",
                            defaultShiftId: d.default_shift_id ? String(d.default_shift_id) : "",
                            verificationMode: d.verification_mode || "both",
                            devicePolicy: d.device_policy || "strict",
                          });
                        }}
                        className="rounded-full bg-slate-100 hover:bg-slate-200 px-3 py-1.5 font-bold text-slate-700"
                      >
                        แก้ไข
                      </button>
                    </div>

                    {members.length > 0 && (
                      <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 overflow-x-auto">
                        {members.slice(0, 6).map((m) => (
                          <EmployeeAvatar key={m.id} employee={m} size="xs" />
                        ))}
                        {members.length > 6 && (
                          <span className="text-[10px] font-bold text-slate-400">+{members.length - 6}</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: SHIFTS                                                     */}
      {/* ===================================================================== */}
      {subTab === "shifts" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveShift} className="lg:col-span-5 glass-card p-6 space-y-3 text-xs">
            <h3 className="font-extrabold text-slate-800 text-sm">
              {editingShiftId ? "แก้ไขกะการทำงาน & เวลาพัก" : "สร้างกะการทำงานใหม่"}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="ชื่อกะ (เช่น กะเช้าปกติ)"
                value={shiftForm.name}
                onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                className="border border-slate-200 bg-white px-3 py-2 font-bold"
              />
              <input
                required
                placeholder="รหัสกะ (เช่น SH-DAY)"
                value={shiftForm.code}
                onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value })}
                className="border border-slate-200 bg-white px-3 py-2 font-mono"
              />
            </div>

            <label className="flex items-center gap-2 font-bold text-slate-700 bg-slate-50 p-2.5 rounded-2xl">
              <input
                type="checkbox"
                checked={shiftForm.isNoShift}
                onChange={(e) => setShiftForm({ ...shiftForm, isNoShift: e.target.checked })}
              />
              ไม่มีกะตายตัว / เวลาอิสระ (Flexible Hours)
            </label>

            {!shiftForm.isNoShift && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-slate-600">เวลาเข้างาน</label>
                    <input
                      type="time"
                      value={shiftForm.startTime}
                      onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                      className="mt-1 w-full border border-slate-200 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600">เวลาเลิกงาน</label>
                    <input
                      type="time"
                      value={shiftForm.endTime}
                      onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                      className="mt-1 w-full border border-slate-200 bg-white px-3 py-2"
                    />
                  </div>
                </div>

                <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3 space-y-2">
                  <p className="font-extrabold text-amber-950">ช่วงเวลาพัก (ห้ามพักก่อนเวลา แต่กลับก่อนได้)</p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="font-bold text-slate-600">เริ่มพัก</label>
                      <input
                        type="time"
                        value={shiftForm.breakStartTime}
                        onChange={(e) => setShiftForm({ ...shiftForm, breakStartTime: e.target.value })}
                        className="mt-1 w-full bg-white px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">สิ้นสุดพัก</label>
                      <input
                        type="time"
                        value={shiftForm.breakEndTime}
                        onChange={(e) => setShiftForm({ ...shiftForm, breakEndTime: e.target.value })}
                        className="mt-1 w-full bg-white px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">รวมพัก (นาที)</label>
                      <input
                        type="number"
                        value={shiftForm.breakMinutes}
                        onChange={(e) => setShiftForm({ ...shiftForm, breakMinutes: e.target.value })}
                        className="mt-1 w-full bg-white px-2 py-1.5 font-bold"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-bold text-slate-600">สายได้ (นาที)</label>
                <input
                  type="number"
                  value={shiftForm.graceMinutes}
                  onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: e.target.value })}
                  className="mt-1 w-full border border-slate-200 bg-white px-2.5 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">เตือนออกก่อน (น.)</label>
                <input
                  type="number"
                  value={shiftForm.earlyLeaveAlertMinutes}
                  onChange={(e) =>
                    setShiftForm({ ...shiftForm, earlyLeaveAlertMinutes: e.target.value })
                  }
                  className="mt-1 w-full border border-slate-200 bg-white px-2.5 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">ค่ากะ (บาท)</label>
                <input
                  type="number"
                  value={shiftForm.shiftAllowance}
                  onChange={(e) => setShiftForm({ ...shiftForm, shiftAllowance: e.target.value })}
                  className="mt-1 w-full border border-slate-200 bg-white px-2.5 py-2"
                />
              </div>
            </div>

            <button type="submit" className="w-full rounded-full bg-slate-900 text-white py-3 font-bold">
              {editingShiftId ? "บันทึกการแก้ไขกะ" : "บันทึกกะการทำงาน"}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-5 text-xs">
            <div className="glass-card p-6 space-y-3">
              <h3 className="font-extrabold text-slate-800 text-sm">กำหนดกะให้พนักงาน / แผนก / ทั้งบริษัท</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={assignShiftForm.targetType}
                  onChange={(e) =>
                    setAssignShiftForm({
                      ...assignShiftForm,
                      targetType: e.target.value as "employee" | "department" | "all",
                    })
                  }
                  className="border border-slate-200 bg-white px-3 py-2 font-bold"
                >
                  <option value="employee">รายบุคคล</option>
                  <option value="department">ทั้งแผนก</option>
                  <option value="all">พนักงานทั้งบริษัท</option>
                </select>

                {assignShiftForm.targetType === "employee" && (
                  <select
                    value={assignShiftForm.employeeId}
                    onChange={(e) =>
                      setAssignShiftForm({ ...assignShiftForm, employeeId: e.target.value })
                    }
                    className="border border-slate-200 bg-white px-3 py-2"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.full_name} ({e.emp_code})
                      </option>
                    ))}
                  </select>
                )}

                {assignShiftForm.targetType === "department" && (
                  <select
                    value={assignShiftForm.departmentId}
                    onChange={(e) =>
                      setAssignShiftForm({ ...assignShiftForm, departmentId: e.target.value })
                    }
                    className="border border-slate-200 bg-white px-3 py-2"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={assignShiftForm.shiftId}
                  onChange={(e) => setAssignShiftForm({ ...assignShiftForm, shiftId: e.target.value })}
                  className="border border-slate-200 bg-white px-3 py-2 font-bold"
                >
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() =>
                  callHrApi("assign_shift", assignShiftForm, "อัปเดตกะการทำงานเรียบร้อยแล้ว")
                }
                className="rounded-full bg-indigo-600 text-white px-5 py-2.5 font-bold"
              >
                ยืนยันการกำหนดกะ
              </button>
            </div>

            <div className="glass-card p-6 space-y-2.5">
              <h3 className="font-extrabold text-slate-800 text-sm">รายการกะทั้งหมด ({shifts.length})</h3>
              {shifts.map((s) => (
                <div
                  key={s.id}
                  className="rounded-3xl border border-slate-200 bg-white p-4 flex items-center justify-between"
                >
                  <div>
                    <p className="font-extrabold text-slate-900">
                      {s.name} ({s.code})
                    </p>
                    <p className="text-slate-500">
                      {s.is_no_shift
                        ? "เวลาอิสระ"
                        : `${s.start_time} - ${s.end_time} • พัก ${s.break_start_time || "12:00"}-${
                            s.break_end_time || "13:00"
                          }`}{" "}
                      • สายได้ {s.grace_minutes} นาที
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingShiftId(s.id);
                      setShiftForm({
                        name: s.name,
                        code: s.code,
                        shiftType: s.shift_type || "morning",
                        startTime: s.start_time || "08:30",
                        endTime: s.end_time || "17:30",
                        graceMinutes: String(s.grace_minutes ?? 15),
                        earlyLeaveAlertMinutes: String(s.early_leave_alert_minutes ?? 15),
                        shiftAllowance: String(s.shift_allowance ?? 0),
                        isNoShift: Boolean(s.is_no_shift),
                        breakMode: s.break_mode || "fixed",
                        breakStartTime: s.break_start_time || "12:00",
                        breakEndTime: s.break_end_time || "13:00",
                        breakMinutes: String(s.break_minutes ?? 60),
                        workPeriods: s.work_periods || "08:30-12:00, 13:00-17:30",
                      });
                    }}
                    className="rounded-full bg-slate-100 px-3.5 py-1.5 font-bold text-slate-700"
                  >
                    แก้ไข
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 4: GPS LOCATIONS & MULTI-SELECT PERMISSIONS                   */}
      {/* ===================================================================== */}
      {subTab === "locations" && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <LocationPermissionsPanel
            employees={employees}
            departments={departments}
            locations={locations}
            employeeLocations={employeeLocations}
            onCallHrApi={callHrApi}
          />
        </motion.div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 5: WARNING RULES, BREAK DURATION & COMPLIANCE                 */}
      {/* ===================================================================== */}
      {subTab === "compliance" && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <HrCompliancePanel
            currentEmployee={currentEmployee}
            employees={employees}
            onNotify={onNotify}
            onRefresh={onRefresh}
          />
        </motion.div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 6: RECRUITMENT & ATS HIRING                                   */}
      {/* ===================================================================== */}
      {subTab === "recruitment" && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <HrRecruitmentTab
            departments={departments}
            onNotify={onNotify}
            onRefreshBootstrap={onRefresh}
          />
        </motion.div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 7: APPROVALS + APPROVAL CHAIN VIEWER & EDITOR                 */}
      {/* ===================================================================== */}
      {subTab === "approvals" && (
        <div className="space-y-6 text-xs">
          {/* แผงตรวจสอบ & เพิ่ม/แก้ไขสายอนุมัติรายพนักงาน และ สายอนุมัติองค์กร */}
          <div
            ref={approvalChainPanelRef}
            className="glass-card p-5 sm:p-6 space-y-4 border border-indigo-200/80"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <GitBranch className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    ตรวจสอบ & ตั้งค่าสายอนุมัติ (รายพนักงาน / มาตรฐานองค์กร)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    เลือกพนักงานเพื่อดูว่ามีผู้อนุมัติลำดับที่ 1, 2, 3... คือใคร และกดเพิ่ม/แก้ไขสายอนุมัติ (1 ขั้น หรือหลายขั้น) ได้จากตรงนี้ทันที
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (chainEditorOpen && chainEditorMode === "employee") {
                      setChainEditorOpen(false);
                    } else {
                      setChainEditorMode("employee");
                      setChainEditorOpen(true);
                    }
                  }}
                  className={`rounded-full px-4 py-2 font-extrabold transition ${
                    chainEditorOpen && chainEditorMode === "employee"
                      ? "bg-slate-900 text-white"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white shadow"
                  }`}
                >
                  {chainEditorOpen && chainEditorMode === "employee"
                    ? "ปิดหน้าต่างแก้ไข"
                    : "✏️ แก้ไขสายอนุมัติพนักงานคนนี้"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (chainEditorOpen && chainEditorMode === "org") {
                      setChainEditorOpen(false);
                    } else {
                      setChainEditorMode("org");
                      setChainEditorOpen(true);
                    }
                  }}
                  className={`rounded-full px-4 py-2 font-extrabold border transition ${
                    chainEditorOpen && chainEditorMode === "org"
                      ? "bg-sky-700 text-white border-sky-700"
                      : "bg-white hover:bg-sky-50 text-sky-800 border-sky-200"
                  }`}
                >
                  ⚙️ สายอนุมัติมาตรฐานองค์กร
                </button>
              </div>
            </div>

            {/* ตัวเลือกพนักงาน + แสดงแผนภาพสายอนุมัติปัจจุบัน */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center bg-slate-50/90 rounded-2xl p-3.5 border border-slate-200/80">
              <div className="lg:col-span-4">
                <label className="text-[11px] font-bold text-slate-500">เลือกพนักงานเพื่อดูสายอนุมัติ</label>
                <select
                  value={chainInspectorEmpId}
                  onChange={(e) => setChainInspectorEmpId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold text-slate-900"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.emp_code} - {emp.full_name} ({emp.department_name || "ไม่ระบุแผนก"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-8 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-500">
                    ลำดับผู้อนุมัติของ{" "}
                    <strong className="text-slate-900">
                      {inspectedEmployee?.full_name || "-"}
                    </strong>
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      inspectedChainPreview.isCustom
                        ? "bg-fuchsia-100 text-fuchsia-800"
                        : "bg-sky-100 text-sky-800"
                    }`}
                  >
                    {inspectedChainPreview.isCustom
                      ? `สายอนุมัติเฉพาะบุคคล (${inspectedChainPreview.steps.length} ขั้น)`
                      : `สายอนุมัติมาตรฐานองค์กร (${inspectedChainPreview.steps.length} ขั้น)`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 font-bold text-slate-700">
                    ผู้ยื่น: {inspectedEmployee?.full_name || "-"}
                  </span>
                  {inspectedChainPreview.steps.map((st) => (
                    <div key={`insp-${st.step}`} className="flex items-center gap-1.5">
                      <span className="text-indigo-500 font-black">→</span>
                      <div className="rounded-xl bg-white border border-indigo-200 px-3 py-1.5 shadow-2xs">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full bg-indigo-600 text-white px-1.5 py-0.2 text-[10px] font-black">
                            ขั้น {st.step}
                          </span>
                          <span className="font-extrabold text-slate-900">{st.title}</span>
                          {st.hasLine && (
                            <span className="rounded-full bg-emerald-100 text-emerald-700 px-1.5 py-0.2 text-[9px] font-black">
                              LINE พร้อม
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5">{st.subtitle}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ฟอร์มแก้ไขสายอนุมัติ (เปิดเมื่อกดปุ่มแก้ไข) */}
            {chainEditorOpen && chainEditorMode === "employee" && inspectedEmployee && (
              <form
                onSubmit={handleSaveEmployeeApprovalChain}
                className="rounded-3xl bg-indigo-50/60 border border-indigo-200 p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-extrabold text-indigo-950 text-sm">
                    แก้ไขสายอนุมัติของ: {inspectedEmployee.full_name} ({inspectedEmployee.emp_code})
                  </h4>
                  <button
                    type="button"
                    onClick={() => setChainEditorOpen(false)}
                    className="p-1.5 rounded-full bg-white text-slate-500 hover:text-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700">
                      หัวหน้างานโดยตรง (Direct Manager)
                    </label>
                    <select
                      value={empChainManagerId}
                      onChange={(e) => setEmpChainManagerId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-bold"
                    >
                      <option value="">-- ไม่ระบุหัวหน้างานโดยตรง (ส่งระดับ Manager) --</option>
                      {activeEmployees
                        .filter((e) => Number(e.id) !== Number(inspectedEmployee.id))
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.emp_code} - {e.full_name} ({e.role.toUpperCase()})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700">รูปแบบลำดับขั้นการอนุมัติ</label>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEmpChainUseCustom(false)}
                        className={`rounded-xl py-2.5 px-3 font-extrabold border transition ${
                          !empChainUseCustom
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        ใช้สายอนุมัติมาตรฐานองค์กร
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEmpChainUseCustom(true)
                        }
                        className={`rounded-xl py-2.5 px-3 font-extrabold border transition ${
                          empChainUseCustom
                            ? "bg-fuchsia-600 text-white border-fuchsia-600"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        กำหนดสายอนุมัติเฉพาะคนนี้
                      </button>
                    </div>
                  </div>
                </div>

                {empChainUseCustom && (
                  <div className="space-y-2">
                    <p className="font-bold text-slate-700">
                      กำหนดลำดับขั้นผู้อนุมัติสำหรับ {inspectedEmployee.full_name} (1 ขั้น หรือหลายขั้นได้อิสระ):
                    </p>
                    {renderStepBuilder(
                      empChainSteps,
                      setEmpChainSteps,
                      inspectedEmployee.id
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setChainEditorOpen(false)}
                    className="rounded-full bg-white border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={savingEmpChain}
                    className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 font-extrabold shadow disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingEmpChain ? "กำลังบันทึก..." : "บันทึกสายอนุมัติพนักงาน"}
                  </button>
                </div>
              </form>
            )}

            {chainEditorOpen && chainEditorMode === "org" && (
              <form
                onSubmit={handleSaveOrgWorkflow}
                className="rounded-3xl bg-sky-50/70 border border-sky-200 p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-extrabold text-sky-950 text-sm">
                    ตั้งค่าสายอนุมัติมาตรฐานทั้งองค์กร (แยกตามประเภทคำขอ)
                  </h4>
                  <button
                    type="button"
                    onClick={() => setChainEditorOpen(false)}
                    className="p-1.5 rounded-full bg-white text-slate-500 hover:text-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {WORKFLOW_REQUEST_TYPES.map((wt) => (
                    <button
                      key={wt.type}
                      type="button"
                      onClick={() => setOrgWfType(wt.type)}
                      className={`rounded-full px-3.5 py-1.5 font-extrabold border transition ${
                        orgWfType === wt.type
                          ? "bg-sky-700 text-white border-sky-700"
                          : "bg-white text-slate-700 border-slate-200"
                      }`}
                    >
                      {wt.title}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="font-bold text-slate-700">ชื่อสายอนุมัติ</label>
                  <input
                    required
                    value={orgWfName}
                    onChange={(e) => setOrgWfName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold"
                  />
                </div>

                {renderStepBuilder(orgWfSteps, setOrgWfSteps)}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setChainEditorOpen(false)}
                    className="rounded-full bg-white border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    ปิด
                  </button>
                  <button
                    type="submit"
                    disabled={savingOrgWf}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sky-700 hover:bg-sky-800 text-white px-5 py-2 font-extrabold shadow disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingOrgWf ? "กำลังบันทึก..." : "บันทึกสายอนุมัติมาตรฐานองค์กร"}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* รายการคำขอลา / WFH */}
          <div className="glass-card p-6 space-y-3">
            <h3 className="font-extrabold text-slate-800 text-sm">
              คำขอลา / WFH ({leaveRequests.filter((l) => l.status === "pending").length} รายการรออนุมัติ)
            </h3>
            <div className="space-y-2.5">
              {leaveRequests.map((lr) => {
                const emp = employees.find((e) => Number(e.id) === Number(lr.employee_id));
                const rawLr = lr as unknown as Record<string, unknown>;
                const medStatus = String(rawLr.med_cert_status || "");
                const medUrl = String(rawLr.med_cert_url || "");
                const daysDisplay = String(rawLr.amount ?? rawLr.days_count ?? rawLr.days ?? 1);
                const unitDisplay = lr.unit === "hour" ? "ชม." : "วัน";
                const reqChain = Array.isArray(lr.approval_chain)
                  ? (lr.approval_chain as ApprovalStep[])
                  : [];
                const fallbackChain = resolveEmployeeChainPreview(emp);

                return (
                  <div
                    key={lr.id}
                    className="rounded-3xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-[240px]">
                      <EmployeeAvatar
                        employee={emp}
                        name={lr.employee_name || `พนักงาน #${lr.employee_id}`}
                        size="md"
                      />
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-extrabold text-slate-900">
                            {lr.employee_name || `พนักงาน #${lr.employee_id}`} •{" "}
                            {lr.leave_type_name || "คำขอลา"}
                          </p>
                          <button
                            type="button"
                            onClick={() => openInspectorForEmployee(Number(lr.employee_id), true)}
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-extrabold"
                          >
                            <GitBranch className="w-3 h-3" /> ดู/แก้สายอนุมัติ
                          </button>
                        </div>
                        {lr.reason && <p className="text-slate-600">{lr.reason}</p>}
                        <p className="text-slate-400">
                          วันที่ {String(lr.start_date).slice(0, 10)} ถึง{" "}
                          {String(lr.end_date).slice(0, 10)} ({daysDisplay} {unitDisplay})
                        </p>

                        {/* แสดงสายอนุมัติของใบลานี้ */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] font-bold text-slate-500">สายอนุมัติ:</span>
                          {reqChain.length > 0
                            ? reqChain.map((st, idx) => (
                                <span
                                  key={`lr-st-${lr.id}-${idx}`}
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                    st.status === "approved"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : st.status === "rejected"
                                      ? "bg-rose-100 text-rose-800"
                                      : Number(lr.current_step || 1) === Number(st.step) &&
                                        lr.status === "pending"
                                      ? "bg-amber-100 text-amber-800 border border-amber-300"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  ขั้น {st.step}: {st.approver_name}{" "}
                                  {st.status === "approved"
                                    ? "✓"
                                    : st.status === "rejected"
                                    ? "✗"
                                    : "(รอ)"}
                                </span>
                              ))
                            : fallbackChain.steps.map((st) => (
                                <span
                                  key={`lr-fb-${lr.id}-${st.step}`}
                                  className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-[10px] font-bold"
                                >
                                  ขั้น {st.step}: {st.title}
                                </span>
                              ))}
                        </div>

                        {medStatus === "pending_upload" && (
                          <span className="inline-block mt-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                            ⏳ รอพนักงานแนบใบรับรองแพทย์ย้อนหลัง
                          </span>
                        )}
                        {medStatus === "attached" && medUrl && (
                          <a
                            href={medUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block mt-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-bold hover:underline"
                          >
                            📎 ดูใบรับรองแพทย์ที่แนบมา
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {lr.status === "pending" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleReviewRequest("review_leave", lr.id, "approved")}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 text-white px-4 py-2 font-bold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> อนุมัติ
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewRequest("review_leave", lr.id, "rejected")}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-700 px-4 py-2 font-bold"
                          >
                            <XCircle className="w-3.5 h-3.5" /> ไม่อนุมัติ
                          </button>
                        </>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-3 py-1 font-bold uppercase text-slate-600">
                          {lr.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              {leaveRequests.length === 0 && (
                <p className="text-center text-slate-400 py-6">ไม่มีรายการคำขอลา</p>
              )}
            </div>
          </div>

          <form
            onSubmit={handleAssignOt}
            className="glass-card p-5 sm:p-6 space-y-3.5 border border-indigo-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-slate-800 text-sm">
                  🌙 กำหนด OT / กะเพิ่มรายวัน (HR Assign)
                </h3>
                <p className="text-[11px] text-slate-500">
                  เมื่อบันทึกแล้ว ปุ่มเช็คอินโอทีจะเด้งขึ้นให้พนักงานทันทีหลังเลิกงานปกติ และส่งเข้า Payroll อัตโนมัติ
                </p>
              </div>
              <div className="flex rounded-full bg-slate-100 p-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setOtTargetType("employee")}
                  className={`px-3 py-1 rounded-full transition ${
                    otTargetType === "employee" ? "bg-indigo-600 text-white shadow" : "text-slate-600"
                  }`}
                >
                  รายพนักงาน
                </button>
                <button
                  type="button"
                  onClick={() => setOtTargetType("department")}
                  className={`px-3 py-1 rounded-full transition ${
                    otTargetType === "department" ? "bg-indigo-600 text-white shadow" : "text-slate-600"
                  }`}
                >
                  ทั้งแผนก
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {otTargetType === "employee" ? (
                <select
                  required
                  value={otEmployeeId}
                  onChange={(e) => setOtEmployeeId(e.target.value)}
                  className="border border-slate-200 bg-white px-3 py-2.5 font-bold"
                >
                  <option value="">-- เลือกพนักงาน --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.emp_code} - {emp.full_name}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  required
                  value={otDepartmentId}
                  onChange={(e) => setOtDepartmentId(e.target.value)}
                  className="border border-slate-200 bg-white px-3 py-2.5 font-bold"
                >
                  <option value="">-- เลือกแผนก --</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              )}

              <input
                type="date"
                required
                value={otDate}
                onChange={(e) => setOtDate(e.target.value)}
                className="border border-slate-200 bg-white px-3 py-2.5 font-bold"
              />

              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={otStartTime}
                  onChange={(e) => setOtStartTime(e.target.value)}
                  className="w-full border border-slate-200 bg-white px-2.5 py-2.5 font-bold"
                />
                <span className="text-slate-400 font-bold">-</span>
                <input
                  type="time"
                  value={otEndTime}
                  onChange={(e) => setOtEndTime(e.target.value)}
                  className="w-full border border-slate-200 bg-white px-2.5 py-2.5 font-bold"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={otReason}
                onChange={(e) => setOtReason(e.target.value)}
                placeholder="เหตุผล / รายละเอียดงานโอที..."
                className="flex-1 border border-slate-200 bg-white px-3.5 py-2.5"
              />
              <button
                type="submit"
                disabled={savingOt}
                className="rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-6 py-2.5 font-extrabold shadow-md disabled:opacity-50"
              >
                {savingOt ? "กำลังบันทึก..." : "บันทึกกำหนด OT"}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-card p-6 space-y-3">
              <h3 className="font-extrabold text-slate-800 text-sm">คำขอทำล่วงเวลา (OT)</h3>
              {overtimeRequests.map((ot) => {
                const emp = employees.find((e) => Number(e.id) === Number(ot.employee_id));
                const chainInfo = resolveEmployeeChainPreview(emp, undefined, undefined, "ot");
                return (
                  <div
                    key={ot.id}
                    className="rounded-3xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <EmployeeAvatar employee={emp} name={ot.employee_name} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-slate-900 truncate">{ot.employee_name}</p>
                          <button
                            type="button"
                            onClick={() => openInspectorForEmployee(Number(ot.employee_id), true)}
                            className="text-[10px] font-extrabold text-indigo-600 hover:underline shrink-0"
                          >
                            [สายอนุมัติ]
                          </button>
                        </div>
                        <p className="text-slate-500 truncate">
                          วันที่ {String(ot.ot_date).slice(0, 10)} • {ot.hours} ชม. ({ot.reason})
                        </p>
                        <p className="text-[10px] text-indigo-600 truncate">
                          ผู้อนุมัติ: {chainInfo.steps.map((s) => s.title).join(" → ")}
                        </p>
                      </div>
                    </div>
                    {ot.status === "pending" ? (
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => handleReviewRequest("review_overtime", ot.id, "approved")}
                          className="rounded-full bg-emerald-600 text-white px-3 py-1.5 font-bold"
                        >
                          อนุมัติ
                        </button>
                        <button
                          onClick={() => handleReviewRequest("review_overtime", ot.id, "rejected")}
                          className="rounded-full bg-rose-100 text-rose-700 px-3 py-1.5 font-bold"
                        >
                          ปฏิเสธ
                        </button>
                      </div>
                    ) : (
                      <span className="font-bold uppercase text-slate-500">{ot.status}</span>
                    )}
                  </div>
                );
              })}
              {overtimeRequests.length === 0 && (
                <p className="text-center text-slate-400 py-6">ไม่มีคำขอ OT</p>
              )}
            </div>

            <div className="glass-card p-6 space-y-3">
              <h3 className="font-extrabold text-slate-800 text-sm">คำขอเบิกค่าใช้จ่าย / ออกนอกสถานที่</h3>
              {expenseClaims.map((ex) => {
                const emp = employees.find((e) => Number(e.id) === Number(ex.employee_id));
                const exTitle = String(
                  (ex as unknown as Record<string, unknown>).title ||
                    (ex as unknown as Record<string, unknown>).description ||
                    "รายการเบิกค่าใช้จ่าย"
                );
                const chainInfo = resolveEmployeeChainPreview(emp, undefined, undefined, "expense");
                return (
                  <div
                    key={`ex-${ex.id}`}
                    className="rounded-3xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <EmployeeAvatar employee={emp} name={ex.employee_name} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-slate-900 truncate">
                            {ex.employee_name} • {exTitle}
                          </p>
                          <button
                            type="button"
                            onClick={() => openInspectorForEmployee(Number(ex.employee_id), true)}
                            className="text-[10px] font-extrabold text-indigo-600 hover:underline shrink-0"
                          >
                            [สายอนุมัติ]
                          </button>
                        </div>
                        <p className="text-emerald-700 font-bold">{formatCurrency(ex.amount)}</p>
                        <p className="text-[10px] text-indigo-600 truncate">
                          ผู้อนุมัติ: {chainInfo.steps.map((s) => s.title).join(" → ")}
                        </p>
                      </div>
                    </div>
                    {ex.status === "pending" ? (
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => handleReviewRequest("review_expense", ex.id, "approved")}
                          className="rounded-full bg-emerald-600 text-white px-3 py-1.5 font-bold"
                        >
                          อนุมัติ
                        </button>
                        <button
                          onClick={() => handleReviewRequest("review_expense", ex.id, "rejected")}
                          className="rounded-full bg-rose-100 text-rose-700 px-3 py-1.5 font-bold"
                        >
                          ปฏิเสธ
                        </button>
                      </div>
                    ) : (
                      <span className="font-bold uppercase text-slate-500">{ex.status}</span>
                    )}
                  </div>
                );
              })}
              {offsiteRequests.map((off) => {
                const emp = employees.find((e) => Number(e.id) === Number(off.employee_id));
                const chainInfo = resolveEmployeeChainPreview(emp, undefined, undefined, "offsite");
                return (
                  <div
                    key={`off-${off.id}`}
                    className="rounded-3xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <EmployeeAvatar employee={emp} name={off.employee_name} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-slate-900 truncate">
                            {off.employee_name} • ออกนอกสถานที่: {off.destination}
                          </p>
                          <button
                            type="button"
                            onClick={() => openInspectorForEmployee(Number(off.employee_id), true)}
                            className="text-[10px] font-extrabold text-indigo-600 hover:underline shrink-0"
                          >
                            [สายอนุมัติ]
                          </button>
                        </div>
                        <p className="text-slate-500">เบี้ยเลี้ยง {formatCurrency(off.allowance_amount)}</p>
                        <p className="text-[10px] text-indigo-600 truncate">
                          ผู้อนุมัติ: {chainInfo.steps.map((s) => s.title).join(" → ")}
                        </p>
                      </div>
                    </div>
                    {off.status === "pending" ? (
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => handleReviewRequest("review_offsite", off.id, "approved")}
                          className="rounded-full bg-emerald-600 text-white px-3 py-1.5 font-bold"
                        >
                          อนุมัติ
                        </button>
                        <button
                          onClick={() => handleReviewRequest("review_offsite", off.id, "rejected")}
                          className="rounded-full bg-rose-100 text-rose-700 px-3 py-1.5 font-bold"
                        >
                          ปฏิเสธ
                        </button>
                      </div>
                    ) : (
                      <span className="font-bold uppercase text-slate-500">{off.status}</span>
                    )}
                  </div>
                );
              })}
              {[...expenseClaims, ...offsiteRequests].length === 0 && (
                <p className="text-center text-slate-400 py-6">ไม่มีรายการรออนุมัติ</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 8: HOLIDAYS & EMP CODE GENERATOR                              */}
      {/* ===================================================================== */}
      {subTab === "holidays" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-6 glass-card p-6 space-y-4">
            <h3 className="font-extrabold text-slate-800 text-sm flex items-center gap-2">
              <Calendar className="w-4 h-4 text-pink-600" /> จัดการวันหยุดประจำปีบริษัท
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await callHrApi(
                  "upsert_holiday",
                  holidayForm,
                  `เพิ่มวันหยุด "${holidayForm.name}" เรียบร้อย`
                );
                if (ok) setHolidayForm({ ...holidayForm, name: "" });
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2"
            >
              <input
                type="date"
                required
                value={holidayForm.holidayDate}
                onChange={(e) => setHolidayForm({ ...holidayForm, holidayDate: e.target.value })}
                className="border border-slate-200 bg-white px-3 py-2"
              />
              <input
                required
                placeholder="ชื่อวันหยุด (เช่น วันสงกรานต์)"
                value={holidayForm.name}
                onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                className="border border-slate-200 bg-white px-3 py-2"
              />
              <button type="submit" className="rounded-full bg-pink-600 text-white py-2 px-3 font-bold">
                + เพิ่มวันหยุด
              </button>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {holidays.map((h) => (
                <div
                  key={h.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3 flex items-center justify-between"
                >
                  <div>
                    <p className="font-bold text-slate-900">{h.name}</p>
                    <p className="text-slate-500">{String(h.holiday_date).slice(0, 10)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => callHrApi("delete_holiday", { id: h.id }, "ลบวันหยุดแล้ว")}
                    className="p-1.5 rounded-full text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              callHrApi(
                "upsert_emp_code_config",
                codeForm,
                "บันทึกรูปแบบรหัสพนักงานอัตโนมัติเรียบร้อย"
              );
            }}
            className="lg:col-span-6 glass-card p-6 space-y-4"
          >
            <h3 className="font-extrabold text-slate-800 text-sm flex items-center gap-2">
              <Hash className="w-4 h-4 text-indigo-600" /> ตั้งค่ารูปแบบรหัสพนักงานอัตโนมัติ
            </h3>
            <div className="space-y-3">
              <div>
                <label className="font-bold text-slate-700">
                  แพทเทิร์นรหัส (ใช้ {"{YYYY}"}, {"{MM}"}, {"{SEQ}"})
                </label>
                <input
                  required
                  value={codeForm.pattern}
                  onChange={(e) => setCodeForm({ ...codeForm, pattern: e.target.value })}
                  className="mt-1 w-full border border-slate-200 bg-white px-3.5 py-2.5 font-mono font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700">จำนวนหลักตัวเลข (Digits)</label>
                  <input
                    type="number"
                    min={2}
                    max={8}
                    value={codeForm.seqDigits}
                    onChange={(e) => setCodeForm({ ...codeForm, seqDigits: e.target.value })}
                    className="mt-1 w-full border border-slate-200 bg-white px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">เลขลำดับถัดไป (Next Seq)</label>
                  <input
                    type="number"
                    min={1}
                    value={codeForm.nextSeq}
                    onChange={(e) => setCodeForm({ ...codeForm, nextSeq: e.target.value })}
                    className="mt-1 w-full border border-slate-200 bg-white px-3 py-2 font-bold"
                  />
                </div>
              </div>
            </div>
            <button type="submit" className="w-full rounded-full bg-indigo-600 text-white py-3 font-extrabold">
              บันทึกรูปแบบรหัสพนักงาน
            </button>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 9: LINE OA, LOGIN & PUSH QUOTA                                */}
      {/* ===================================================================== */}
      {subTab === "line" && (
        <LineIntegrationPanel
          actorRole={currentEmployee.role}
          onNotify={onNotify}
        />
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 10: APPROVAL WORKFLOWS (ตั้งค่าสายอนุมัติตามลำดับ)             */}
      {/* ===================================================================== */}
      {subTab === "workflows" && (
        <div className="space-y-6 text-xs">
          <div className="glass-card p-5 sm:p-6 space-y-5 border border-indigo-200/80">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <GitBranch className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    10. ตั้งค่าสายอนุมัติตามลำดับ (กำหนดได้อิสระ 1 ขั้น หรือหลายขั้น)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    เลือกประเภทคำขอเพื่อกำหนดจำนวนขั้นอนุมัติมาตรฐานขององค์กร (ลบเหลือ 1 ขั้น หรือเพิ่ม 2-3 ขั้นได้อิสระ)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubTab("approvals")}
                className="rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-4 py-2 font-extrabold"
              >
                👤 ตั้งค่าสายอนุมัติรายพนักงาน
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {WORKFLOW_REQUEST_TYPES.map((wt) => {
                const wf = approvalWorkflows.find((w) => w.request_type === wt.type);
                const count = Array.isArray(wf?.steps_config)
                  ? wf.steps_config.length
                  : wt.defaultSteps.length;
                return (
                  <button
                    key={wt.type}
                    type="button"
                    onClick={() => setOrgWfType(wt.type)}
                    className={`rounded-full px-4 py-2 font-extrabold border transition flex items-center gap-1.5 ${
                      orgWfType === wt.type
                        ? "bg-indigo-600 text-white border-indigo-600 shadow"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                    }`}
                  >
                    <span>{wt.title}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] ${
                        orgWfType === wt.type
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {count} ขั้น
                    </span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSaveOrgWorkflow} className="space-y-4">
              <div>
                <label className="font-bold text-slate-700">ชื่อสายอนุมัติ</label>
                <input
                  required
                  value={orgWfName}
                  onChange={(e) => setOrgWfName(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 font-bold"
                />
              </div>

              {renderStepBuilder(orgWfSteps, setOrgWfSteps)}

              <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 p-4 space-y-2">
                <p className="font-extrabold text-indigo-950">ลำดับการอนุมัติที่จะทำงานจริง:</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white border border-slate-200 px-3 py-1 font-bold text-slate-700">
                    พนักงานยื่นคำขอ
                  </span>
                  {orgWfSteps.map((s, idx) => (
                    <div key={`wf-prev-${idx}`} className="flex items-center gap-2">
                      <span className="text-indigo-500 font-black">→</span>
                      <span className="rounded-full bg-indigo-600 text-white px-3 py-1 font-bold">
                        ขั้น {idx + 1}: {s.label}
                      </span>
                    </div>
                  ))}
                  <span className="text-indigo-500 font-black">→</span>
                  <span className="rounded-full bg-emerald-600 text-white px-3 py-1 font-bold">
                    อนุมัติสมบูรณ์
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingOrgWf}
                className="w-full rounded-full bg-gradient-to-r from-indigo-600 to-sky-600 hover:brightness-105 text-white py-3 font-extrabold shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {savingOrgWf ? "กำลังบันทึก..." : "บันทึกการตั้งค่าสายอนุมัติ"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6-CATEGORY EMPLOYEE ADD / EDIT MODAL                                  */}
      {/* ===================================================================== */}
      <ModalPortal>
        <AnimatePresence>
          {empModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
              onClick={() => setEmpModalOpen(false)}
            >
              <motion.form
                initial={{ scale: 0.94, y: 18, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.94, y: 16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 26 }}
                onSubmit={handleSaveEmployee}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-[2rem] max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl text-xs border-2 border-white/80"
              >
                <div className="p-5 sm:p-6 app-hr-skin text-white flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <EmployeeAvatar
                      name={empForm.fullName || "พนักงานใหม่"}
                      photoUrl={empForm.profilePhotoUrl}
                      size="lg"
                    />
                    <div>
                      <span className="text-[10px] font-bold uppercase bg-white/15 px-2.5 py-0.5 rounded-full">
                        <Sparkles className="w-3 h-3 inline mr-1" /> ทะเบียนประวัติพนักงาน 6 หมวด
                      </span>
                      <h3 className="text-lg font-extrabold mt-1">
                        {editingEmpId ? `แก้ไขข้อมูล: ${empForm.fullName}` : "เพิ่มพนักงานใหม่เข้าสู่ระบบ"}
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEmpModalOpen(false)}
                    className="p-2 rounded-full bg-white/15 hover:bg-white/25"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5 font-bold">
                  {[
                    { id: 1, label: "1. ข้อมูลส่วนตัว & รูป" },
                    { id: 2, label: "2. การจ้างงาน & หัวหน้า" },
                    { id: 3, label: "3. กะ, GPS & ความปลอดภัย" },
                    { id: 4, label: "4. โควตาวันลา & สายอนุมัติ" },
                    { id: 5, label: "5. บัญชีธนาคาร & ภาษี" },
                    { id: 6, label: "6. ทักษะ & การศึกษา" },
                  ].map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setEmpFormSection(sec.id)}
                      className={`px-3.5 py-1.5 rounded-full transition ${
                        empFormSection === sec.id
                          ? "bg-indigo-600 text-white shadow"
                          : "bg-white text-slate-700 border border-slate-200"
                      }`}
                    >
                      {sec.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                  {empFormSection === 1 && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">รหัสพนักงาน *</label>
                          <input
                            required
                            value={empForm.empCode}
                            onChange={(e) => setEmpForm({ ...empForm, empCode: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">ชื่อ-นามสกุล *</label>
                          <input
                            required
                            value={empForm.fullName}
                            onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">ชื่อเล่น / ชื่อเรียก</label>
                          <input
                            placeholder="เช่น นนท์, เมย์"
                            value={empForm.nickname}
                            onChange={(e) => setEmpForm({ ...empForm, nickname: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">อีเมลเข้าสู่ระบบ *</label>
                          <input
                            type="email"
                            required
                            value={empForm.email}
                            onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">เบอร์โทรศัพท์ (สำหรับปุ่มโทรด่วน)</label>
                          <input
                            placeholder="เช่น 0812345678"
                            value={empForm.phone}
                            onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">เลขบัตรประชาชน</label>
                          <input
                            value={empForm.nationalId}
                            onChange={(e) => setEmpForm({ ...empForm, nationalId: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">วันเกิด</label>
                          <input
                            type="date"
                            value={empForm.birthDate}
                            onChange={(e) => setEmpForm({ ...empForm, birthDate: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">เพศ</label>
                          <select
                            value={empForm.gender}
                            onChange={(e) => setEmpForm({ ...empForm, gender: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          >
                            <option value="ชาย">ชาย</option>
                            <option value="หญิง">หญิง</option>
                            <option value="ไม่ระบุ">ไม่ระบุ</option>
                          </select>
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">รูปโปรไฟล์พนักงาน *</label>
                          <label className="mt-1 cursor-pointer flex items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/70 py-2 px-3 font-extrabold text-indigo-700">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{uploadingPhoto ? "กำลังอัปโหลด..." : "อัปโหลดรูปโปรไฟล์"}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleProfilePhotoUpload(f);
                              }}
                            />
                          </label>
                        </div>
                      </div>

                      <input
                        placeholder="ที่อยู่ปัจจุบัน"
                        value={empForm.address}
                        onChange={(e) => setEmpForm({ ...empForm, address: e.target.value })}
                        className="w-full border border-slate-200 px-3.5 py-2.5"
                      />

                      <div className="grid grid-cols-2 gap-3">
                        <input
                          placeholder="ชื่อผู้ติดต่อฉุกเฉิน"
                          value={empForm.emergencyContactName}
                          onChange={(e) =>
                            setEmpForm({ ...empForm, emergencyContactName: e.target.value })
                          }
                          className="border border-slate-200 px-3.5 py-2"
                        />
                        <input
                          placeholder="เบอร์โทรฉุกเฉิน"
                          value={empForm.emergencyContactPhone}
                          onChange={(e) =>
                            setEmpForm({ ...empForm, emergencyContactPhone: e.target.value })
                          }
                          className="border border-slate-200 px-3.5 py-2"
                        />
                      </div>
                    </div>
                  )}

                  {empFormSection === 2 && (
                    <div className="space-y-3">
                      <div>
                        <label className="font-bold text-slate-700">บริษัท / บริษัทย่อย / สาขาที่สังกัด *</label>
                        <select
                          value={empForm.companyId}
                          onChange={(e) => setEmpForm({ ...empForm, companyId: e.target.value })}
                          className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold text-sky-800 bg-sky-50/40"
                        >
                          {companies.length > 0 ? (
                            companies.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} {c.branch_name ? `— สาขา${c.branch_name}` : ""} ({c.code})
                              </option>
                            ))
                          ) : (
                            <option value="1">สำนักงานใหญ่ (HQ)</option>
                          )}
                        </select>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">สิทธิ์การใช้งาน (Role)</label>
                          <select
                            value={empForm.role}
                            onChange={(e) => setEmpForm({ ...empForm, role: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          >
                            <option value="employee">พนักงานทั่วไป (Employee)</option>
                            <option value="supervisor">หัวหน้างานแผนก (Supervisor)</option>
                            <option value="manager">ผู้จัดการแผนก (Manager)</option>
                            <option value="hr">ฝ่ายบุคคล (HR)</option>
                            <option value="admin">ผู้ดูแลระบบ (Admin)</option>
                          </select>
                          {empForm.role === "hr" && (
                            <select
                              value={empForm.hrLevel}
                              onChange={(e) => setEmpForm({ ...empForm, hrLevel: e.target.value })}
                              className="mt-1.5 w-full border border-indigo-300 bg-indigo-50/70 px-3 py-1.5 font-bold text-indigo-900 rounded-xl"
                            >
                              <option value="officer">ระดับ 1: เจ้าหน้าที่ HR</option>
                              <option value="supervisor">ระดับ 2: หัวหน้า HR</option>
                              <option value="manager">ระดับ 3: ผู้จัดการ HR</option>
                            </select>
                          )}
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">แผนก</label>
                          <select
                            value={empForm.departmentId}
                            onChange={(e) => setEmpForm({ ...empForm, departmentId: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          >
                            <option value="">-- เลือกแผนก --</option>
                            {departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">ตำแหน่ง</label>
                          <input
                            value={empForm.position}
                            onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="font-bold text-slate-700">
                          หัวหน้างาน / ผู้รับผิดชอบดูแลพนักงานคนนี้ (สำหรับสายอนุมัติ, แชต และโทรด่วน)
                        </label>
                        <select
                          value={empForm.managerId}
                          onChange={(e) => setEmpForm({ ...empForm, managerId: e.target.value })}
                          className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                        >
                          <option value="">-- ไม่ระบุหัวหน้างานโดยตรง --</option>
                          {employees
                            .filter((e) => e.id !== editingEmpId)
                            .map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.full_name} ({e.emp_code}) - {e.role.toUpperCase()}
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">วันที่เริ่มงาน</label>
                          <input
                            type="date"
                            value={empForm.hireDate}
                            onChange={(e) => setEmpForm({ ...empForm, hireDate: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">รอบจ่ายเงินเดือน</label>
                          <select
                            value={empForm.payCycle}
                            onChange={(e) => setEmpForm({ ...empForm, payCycle: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          >
                            <option value="monthly">รายเดือน (Monthly)</option>
                            <option value="semi_monthly">ครึ่งเดือน (Semi-monthly)</option>
                            <option value="weekly">รายสัปดาห์ (Weekly)</option>
                            <option value="daily">รายวัน (Daily)</option>
                          </select>
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">สถานะการจ้างงาน</label>
                          <select
                            value={empForm.employmentStatus}
                            onChange={(e) =>
                              setEmpForm({ ...empForm, employmentStatus: e.target.value })
                            }
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          >
                            <option value="active">พนักงานประจำ (Active)</option>
                            <option value="probation">ทดลองงาน (Probation)</option>
                            <option value="resigned">ลาออก (Resigned)</option>
                          </select>
                        </div>
                      </div>

                      {(!editingEmpId || canViewSalary) && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="font-bold text-slate-700">ฐานเงินเดือน (บาท)</label>
                            <input
                              type="number"
                              value={empForm.baseSalary}
                              onChange={(e) => setEmpForm({ ...empForm, baseSalary: e.target.value })}
                              className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700">อัตราค่าแรง/ชม. (OT)</label>
                            <input
                              type="number"
                              value={empForm.hourlyRate}
                              onChange={(e) => setEmpForm({ ...empForm, hourlyRate: e.target.value })}
                              className="mt-1 w-full border border-slate-200 px-3 py-2"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700">ค่าตำแหน่ง (บาท)</label>
                            <input
                              type="number"
                              value={empForm.positionAllowance}
                              onChange={(e) =>
                                setEmpForm({ ...empForm, positionAllowance: e.target.value })
                              }
                              className="mt-1 w-full border border-slate-200 px-3 py-2"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {empFormSection === 3 && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">กะการทำงาน</label>
                          <select
                            value={empForm.shiftId}
                            onChange={(e) => setEmpForm({ ...empForm, shiftId: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          >
                            {shifts.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2 rounded-2xl bg-sky-50/60 border border-sky-200 p-3">
                          <WeeklyOffDaysPicker
                            label="วันทำงาน / วันหยุดประจำสัปดาห์ของพนักงาน"
                            value={empForm.weeklyOffDays}
                            onChange={(val) => setEmpForm({ ...empForm, weeklyOffDays: val })}
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">โหมดตรวจยืนยัน</label>
                          <select
                            value={empForm.verificationMode}
                            onChange={(e) =>
                              setEmpForm({ ...empForm, verificationMode: e.target.value })
                            }
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          >
                            <option value="inherit">ตามนโยบายแผนก</option>
                            <option value="both">📸 รูปถ่าย + 📍 GPS</option>
                            <option value="biometric_gps">👆 สแกนนิ้ว + 📍 GPS</option>
                            <option value="photo_or_biometric_gps">📸 รูปถ่าย+GPS หรือ 👆 สแกนนิ้ว+GPS (2 แถบ)</option>
                            <option value="gps">📍 GPS เท่านั้น</option>
                            <option value="photo">📸 รูปถ่ายเท่านั้น</option>
                            <option value="biometric">👆 สแกนนิ้วเท่านั้น</option>
                            <option value="none">✨ อิสระ</option>
                          </select>
                          <label className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={empForm.allowFingerprint}
                              onChange={(e) =>
                                setEmpForm({ ...empForm, allowFingerprint: e.target.checked })
                              }
                              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>อนุญาตให้ลงทะเบียน / สแกนลายนิ้วมือ (Passkey)</span>
                          </label>
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">นโยบายอุปกรณ์</label>
                          <select
                            value={empForm.devicePolicy}
                            onChange={(e) => setEmpForm({ ...empForm, devicePolicy: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2"
                          >
                            <option value="inherit">ตามนโยบายแผนก</option>
                            <option value="strict">🔒 เครื่องเดิมเท่านั้น</option>
                            <option value="warn">⚠️ แจ้งเตือนเครื่องใหม่</option>
                            <option value="any">📱 ได้ทุกเครื่อง</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">รหัส PIN เข้าใช้งาน</label>
                          <input
                            value={empForm.pinCode}
                            onChange={(e) => setEmpForm({ ...empForm, pinCode: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-mono"
                          />
                        </div>
                        <div className="flex items-end">
                          <label className="flex items-center gap-2 font-bold text-amber-800 bg-amber-50 p-2.5 rounded-2xl w-full">
                            <input
                              type="checkbox"
                              checked={empForm.resetDevice}
                              onChange={(e) =>
                                setEmpForm({ ...empForm, resetDevice: e.target.checked })
                              }
                            />
                            ปลดล็อกเครื่องหลักที่ผูกไว้
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {empFormSection === 4 && (
                    <div className="space-y-5">
                      {/* ส่วนที่ 1: โควตาวันลา */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700">ลาพักร้อน (วัน/ปี)</label>
                          <input
                            type="number"
                            value={empForm.annualLeaveQuota}
                            onChange={(e) =>
                              setEmpForm({ ...empForm, annualLeaveQuota: e.target.value })
                            }
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">ลาป่วย (วัน/ปี)</label>
                          <input
                            type="number"
                            value={empForm.sickLeaveQuota}
                            onChange={(e) => setEmpForm({ ...empForm, sickLeaveQuota: e.target.value })}
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">ลากิจ (ชม./ปี)</label>
                          <input
                            type="number"
                            value={empForm.personalLeaveQuota}
                            onChange={(e) =>
                              setEmpForm({ ...empForm, personalLeaveQuota: e.target.value })
                            }
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">วันหยุดสะสม</label>
                          <input
                            type="number"
                            value={empForm.accumulatedHolidayQuota}
                            onChange={(e) =>
                              setEmpForm({ ...empForm, accumulatedHolidayQuota: e.target.value })
                            }
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700">ลากิจพิเศษ</label>
                          <input
                            type="number"
                            value={empForm.specialLeaveQuota}
                            onChange={(e) =>
                              setEmpForm({ ...empForm, specialLeaveQuota: e.target.value })
                            }
                            className="mt-1 w-full border border-slate-200 px-3 py-2 font-bold"
                          />
                        </div>
                      </div>

                      {/* ส่วนที่ 2: ตั้งค่าสายอนุมัติการลา & คำขอของพนักงานคนนี้ */}
                      <div className="rounded-3xl bg-indigo-50/70 border border-indigo-200 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <GitBranch className="w-4 h-4 text-indigo-600" />
                            <div>
                              <h4 className="font-extrabold text-indigo-950 text-sm">
                                ตั้งค่าสายอนุมัติการลา & คำขอของพนักงานคนนี้
                              </h4>
                              <p className="text-[11px] text-indigo-800/80">
                                กำหนดหัวหน้างานโดยตรง หรือระบุลำดับขั้นผู้อนุมัติ (1 ขั้นจบ หรือหลายขั้น 1 → 2 → 3) เฉพาะคนนี้ได้อิสระ
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="font-bold text-slate-700">
                              หัวหน้างานโดยตรง (ผู้อนุมัติหลัก)
                            </label>
                            <select
                              value={empForm.managerId}
                              onChange={(e) =>
                                setEmpForm({ ...empForm, managerId: e.target.value })
                              }
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold"
                            >
                              <option value="">-- ไม่ระบุหัวหน้าตรง (ส่งระดับ Manager) --</option>
                              {activeEmployees
                                .filter((e) => Number(e.id) !== Number(editingEmpId || 0))
                                .map((e) => (
                                  <option key={e.id} value={e.id}>
                                    {e.emp_code} - {e.full_name} ({e.role.toUpperCase()})
                                  </option>
                                ))}
                            </select>
                          </div>

                          <div>
                            <label className="font-bold text-slate-700">รูปแบบสายอนุมัติ</label>
                            <div className="mt-1 grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setEmpForm({ ...empForm, useCustomApproval: false })
                                }
                                className={`rounded-xl py-2 px-2.5 font-extrabold border transition ${
                                  !empForm.useCustomApproval
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-white text-slate-700 border-slate-200"
                                }`}
                              >
                                มาตรฐานองค์กร
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEmpForm((prev) => ({
                                    ...prev,
                                    useCustomApproval: true,
                                    customApprovalChain:
                                      prev.customApprovalChain.length > 0
                                        ? prev.customApprovalChain
                                        : [
                                            {
                                              step: 1,
                                              approver_type: "direct_manager",
                                              label: "หัวหน้างานโดยตรง",
                                            },
                                          ],
                                  }))
                                }
                                className={`rounded-xl py-2 px-2.5 font-extrabold border transition ${
                                  empForm.useCustomApproval
                                    ? "bg-fuchsia-600 text-white border-fuchsia-600"
                                    : "bg-white text-slate-700 border-slate-200"
                                }`}
                              >
                                กำหนดเฉพาะคนนี้
                              </button>
                            </div>
                          </div>
                        </div>

                        {empForm.useCustomApproval &&
                          renderStepBuilder(
                            empForm.customApprovalChain,
                            (updater) =>
                              setEmpForm((prev) => ({
                                ...prev,
                                customApprovalChain:
                                  typeof updater === "function"
                                    ? updater(prev.customApprovalChain)
                                    : updater,
                              })),
                            editingEmpId
                          )}

                        {/* ตัวอย่างสายอนุมัติที่จะทำงานจริง */}
                        <div className="rounded-2xl bg-white border border-indigo-100 p-3 space-y-1.5">
                          <p className="text-[11px] font-extrabold text-slate-700">
                            ลำดับสายอนุมัติที่จะใช้จริงเมื่อยื่นลา:
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-bold text-slate-700">
                              พนักงานยื่นลา
                            </span>
                            {modalChainPreview.steps.map((st) => (
                              <div key={`modal-prev-${st.step}`} className="flex items-center gap-1.5">
                                <span className="text-indigo-500 font-black">→</span>
                                <span className="rounded-full bg-indigo-600 text-white px-2.5 py-1 font-bold">
                                  ขั้น {st.step}: {st.title}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {empFormSection === 5 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-bold text-slate-700">ธนาคารรับเงินเดือน</label>
                        <input
                          value={empForm.bankName}
                          onChange={(e) => setEmpForm({ ...empForm, bankName: e.target.value })}
                          className="mt-1 w-full border border-slate-200 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700">เลขที่บัญชีธนาคาร</label>
                        <input
                          value={empForm.bankAccountNo}
                          onChange={(e) => setEmpForm({ ...empForm, bankAccountNo: e.target.value })}
                          className="mt-1 w-full border border-slate-200 px-3 py-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700">เลขประกันสังคม (SSO)</label>
                        <input
                          value={empForm.ssoNumber}
                          onChange={(e) => setEmpForm({ ...empForm, ssoNumber: e.target.value })}
                          className="mt-1 w-full border border-slate-200 px-3 py-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700">ค่าลดหย่อนภาษีรวม (บาท/ปี)</label>
                        <input
                          type="number"
                          value={empForm.taxAllowanceAmount}
                          onChange={(e) =>
                            setEmpForm({ ...empForm, taxAllowanceAmount: e.target.value })
                          }
                          className="mt-1 w-full border border-slate-200 px-3 py-2"
                        />
                      </div>
                    </div>
                  )}

                  {empFormSection === 6 && (
                    <div className="space-y-3">
                      <div>
                        <label className="font-bold text-slate-700">วุฒิการศึกษา (แสดงใน Portfolio อัตโนมัติ)</label>
                        <input
                          placeholder="เช่น ปริญญาตรี บริหารธุรกิจ / วิศวกรรมศาสตร์"
                          value={empForm.education}
                          onChange={(e) => setEmpForm({ ...empForm, education: e.target.value })}
                          className="mt-1 w-full border border-slate-200 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700">ทักษะความสามารถพิเศษ (คั่นด้วยลูกน้ำ ,)</label>
                        <input
                          placeholder="เช่น การบริหารทีม, Excel ขั้นสูง, การเจรจาต่อรอง"
                          value={empForm.skills}
                          onChange={(e) => setEmpForm({ ...empForm, skills: e.target.value })}
                          className="mt-1 w-full border border-slate-200 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700">บันทึกเอกสารแนบ / หมายเหตุ HR</label>
                        <textarea
                          rows={3}
                          value={empForm.attachmentNotes}
                          onChange={(e) =>
                            setEmpForm({ ...empForm, attachmentNotes: e.target.value })
                          }
                          className="mt-1 w-full border border-slate-200 px-3 py-2"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setEmpModalOpen(false)}
                    className="rounded-full bg-white border border-slate-200 px-5 py-2.5 font-bold text-slate-700"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="rounded-full bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white px-6 py-2.5 font-extrabold shadow-lg"
                  >
                    {editingEmpId ? "บันทึกการแก้ไขข้อมูลพนักงาน" : "บันทึกเพิ่มพนักงานใหม่"}
                  </button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
}