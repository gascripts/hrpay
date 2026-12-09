import { sql } from '@/lib/db';

export interface LicenseStatus {
  valid: boolean;
  status: 'ACTIVE' | 'EXPIRED' | 'UNLICENSED' | 'SUSPENDED';
  plan: string;
  licenseKey: string | null;
  expiresAt: string | null;
  maxEmployees: number;
  maxBranches: number;
  usage: {
    employees: number;
    branches: number;
  };
  message?: string;
}

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // Re-verify กับ License Master ทุก 12 ชั่วโมง

let schemaEnsured = false;

export async function ensureLicenseSchema() {
  if (schemaEnsured) return;
  await sql`
    ALTER TABLE companies
      ADD COLUMN IF NOT EXISTS slug text,
      ADD COLUMN IF NOT EXISTS license_key text,
      ADD COLUMN IF NOT EXISTS license_status text DEFAULT 'UNLICENSED',
      ADD COLUMN IF NOT EXISTS license_plan text DEFAULT 'TRIAL',
      ADD COLUMN IF NOT EXISTS license_expires_at timestamptz,
      ADD COLUMN IF NOT EXISTS max_employees integer DEFAULT 20,
      ADD COLUMN IF NOT EXISTS max_branches integer DEFAULT 1,
      ADD COLUMN IF NOT EXISTS license_verified_at timestamptz
  `;
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_slug_unique
    ON companies (LOWER(slug)) WHERE slug IS NOT NULL AND slug <> ''
  `;
  schemaEnsured = true;
}

export async function verifyRemoteLicense(licenseKey: string, deviceId: string, companyName?: string) {
  const masterUrl = process.env.LICENSE_MASTER_URL;
  if (!masterUrl) {
    throw new Error('ยังไม่ได้ตั้งค่า LICENSE_MASTER_URL ใน Environment Variables (.env)');
  }

  const res = await fetch(masterUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'verify',
      product_code: 'HRPAY',
      license_key: licenseKey.trim().toUpperCase(),
      device_id: deviceId,
      device_name: companyName || 'HRPay Tenant',
    }),
    cache: 'no-store',
  });

  const data = await res.json();
  if (!res.ok || !data.valid) {
    return {
      valid: false as const,
      message: data.message || 'License Key ไม่ถูกต้อง หมดอายุ หรือไม่รองรับระบบ HRPay',
    };
  }

  return {
    valid: true as const,
    plan: String(data.plan || 'PRO'),
    expiresAt: data.expires_at ? String(data.expires_at) : null,
    maxEmployees: Number(data.limits?.max_employees ?? 20),
    maxBranches: Number(data.limits?.max_branches ?? 1),
    companyName: String(data.company_name || ''),
  };
}

export async function getCompanyLicenseGuard(companyId: string, forceRefresh = false): Promise<LicenseStatus> {
  await ensureLicenseSchema();

  const rows = await sql`
    SELECT id, name, license_key, license_status, license_plan,
           license_expires_at, max_employees, max_branches, license_verified_at
    FROM companies
    WHERE id = ${companyId}
    LIMIT 1
  `;

  const comp = rows[0];
  if (!comp) {
    return {
      valid: false,
      status: 'UNLICENSED',
      plan: 'NONE',
      licenseKey: null,
      expiresAt: null,
      maxEmployees: 0,
      maxBranches: 0,
      usage: { employees: 0, branches: 0 },
      message: 'ไม่พบข้อมูลบริษัทในระบบ',
    };
  }

  const [empCountRow] = await sql`
    SELECT COUNT(*)::int AS total FROM employees
    WHERE company_id = ${companyId} AND COALESCE(UPPER(status), 'ACTIVE') = 'ACTIVE'
  `;
  const [branchCountRow] = await sql`
    SELECT COUNT(*)::int AS total FROM branches WHERE company_id = ${companyId}
  `;
  const usage = {
    employees: Number(empCountRow?.total ?? 0),
    branches: Number(branchCountRow?.total ?? 0),
  };

  if (!comp.license_key) {
    return {
      valid: false,
      status: 'UNLICENSED',
      plan: 'NONE',
      licenseKey: null,
      expiresAt: null,
      maxEmployees: Number(comp.max_employees || 0),
      maxBranches: Number(comp.max_branches || 0),
      usage,
      message: 'กรุณาเปิดใช้งาน License Key เพื่อปลดล็อกการใช้งานระบบ',
    };
  }

  const now = Date.now();
  const lastVerified = comp.license_verified_at ? new Date(comp.license_verified_at).getTime() : 0;

  if (forceRefresh || now - lastVerified > CACHE_TTL_MS) {
    try {
      const remote = await verifyRemoteLicense(comp.license_key, companyId, comp.name);
      const nextStatus = remote.valid ? 'ACTIVE' : 'EXPIRED';
      await sql`
        UPDATE companies SET
          license_status = ${nextStatus},
          license_plan = ${remote.valid ? remote.plan : comp.license_plan},
          license_expires_at = ${remote.valid ? remote.expiresAt : comp.license_expires_at},
          max_employees = ${remote.valid ? remote.maxEmployees : comp.max_employees},
          max_branches = ${remote.valid ? remote.maxBranches : comp.max_branches},
          license_verified_at = NOW()
        WHERE id = ${companyId}
      `;
      comp.license_status = nextStatus;
      if (remote.valid) {
        comp.license_plan = remote.plan;
        comp.license_expires_at = remote.expiresAt;
        comp.max_employees = remote.maxEmployees;
        comp.max_branches = remote.maxBranches;
      }
    } catch {
      // Offline Grace Period: หากติดต่อ License Master ไม่ได้ชั่วคราว ให้ใช้ Cache ล่าสุดต่อได้
    }
  }

  const isExpired = comp.license_expires_at && new Date(comp.license_expires_at).getTime() < now;
  const valid = comp.license_status === 'ACTIVE' && !isExpired;

  return {
    valid,
    status: isExpired ? 'EXPIRED' : (comp.license_status as LicenseStatus['status']),
    plan: String(comp.license_plan || 'PRO'),
    licenseKey: String(comp.license_key),
    expiresAt: comp.license_expires_at ? new Date(comp.license_expires_at).toISOString() : null,
    maxEmployees: Number(comp.max_employees || 20),
    maxBranches: Number(comp.max_branches || 1),
    usage,
    message: valid ? undefined : 'License หมดอายุหรือถูกระงับ กรุณาต่ออายุแพ็กเกจ',
  };
}

export async function assertLicenseActive(companyId: string) {
  const guard = await getCompanyLicenseGuard(companyId);
  if (!guard.valid) {
    throw new Error(guard.message || 'License ไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
  }
  return guard;
}

export async function assertEmployeeQuota(companyId: string) {
  const guard = await assertLicenseActive(companyId);
  if (guard.usage.employees >= guard.maxEmployees) {
    throw new Error(`เกินโควตาพนักงานสูงสุดตามแพ็กเกจ (${guard.usage.employees}/${guard.maxEmployees} คน) กรุณาอัปเกรด License`);
  }
}

export async function assertBranchQuota(companyId: string) {
  const guard = await assertLicenseActive(companyId);
  if (guard.usage.branches >= guard.maxBranches) {
    throw new Error(`เกินโควตาสาขาสูงสุดตามแพ็กเกจ (${guard.usage.branches}/${guard.maxBranches} สาขา) กรุณาอัปเกรด License`);
  }
}
