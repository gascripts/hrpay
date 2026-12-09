import { query } from '@/lib/db';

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

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // Re-verify กับ Supabase Master ทุก 12 ชั่วโมง

let schemaEnsured = false;

export async function ensureLicenseSchema() {
  if (schemaEnsured) return;
  await query(`
    ALTER TABLE hr_companies
      ADD COLUMN IF NOT EXISTS slug TEXT,
      ADD COLUMN IF NOT EXISTS license_key TEXT,
      ADD COLUMN IF NOT EXISTS license_status TEXT DEFAULT 'UNLICENSED',
      ADD COLUMN IF NOT EXISTS license_plan TEXT DEFAULT 'TRIAL',
      ADD COLUMN IF NOT EXISTS license_expires_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS max_employees INTEGER DEFAULT 20,
      ADD COLUMN IF NOT EXISTS max_branches INTEGER DEFAULT 1,
      ADD COLUMN IF NOT EXISTS license_verified_at TIMESTAMPTZ
  `);
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_hr_companies_slug_unique
    ON hr_companies (LOWER(slug)) WHERE slug IS NOT NULL AND slug <> ''
  `);
  schemaEnsured = true;
}

export async function verifyRemoteLicense(licenseKey: string, deviceId: string, companyName?: string) {
  const sbUrl = (process.env.LICENSE_SUPABASE_URL || 'https://pnhtcxumapthwzawplzd.supabase.co').replace(/\/$/, '');
  const sbKey = process.env.LICENSE_SUPABASE_ANON_KEY;

  if (!sbKey) {
    throw new Error('ยังไม่ได้ตั้งค่า LICENSE_SUPABASE_ANON_KEY ใน Environment Variables (.env)');
  }

  const res = await fetch(`${sbUrl}/rest/v1/rpc/verify_hrpay_license`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: sbKey,
      Authorization: `Bearer ${sbKey}`,
    },
    body: JSON.stringify({
      p_license_key: licenseKey.trim().toUpperCase(),
      p_tenant_id: deviceId || companyName || null,
    }),
    cache: 'no-store',
  });

  const data = await res.json();
  if (!res.ok || !data?.valid) {
    return {
      valid: false as const,
      message: data?.message || 'License Key ไม่ถูกต้อง หมดอายุ หรือไม่รองรับระบบ HRPay',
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

  const { rows } = await query<{
    id: string;
    name: string;
    license_key: string | null;
    license_status: string | null;
    license_plan: string | null;
    license_expires_at: string | null;
    max_employees: number | null;
    max_branches: number | null;
    license_verified_at: string | null;
  }>(
    `SELECT id, name, license_key, license_status, license_plan,
            license_expires_at, max_employees, max_branches, license_verified_at
     FROM hr_companies
     WHERE id = $1
     LIMIT 1`,
    [companyId]
  );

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

  const empRes = await query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM hr_employees
     WHERE company_id = $1 AND COALESCE(UPPER(status), 'ACTIVE') = 'ACTIVE'`,
    [companyId]
  );
  const branchRes = await query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM hr_branches
     WHERE company_id = $1 AND COALESCE(is_active, TRUE) = TRUE`,
    [companyId]
  );
  const usage = {
    employees: Number(empRes.rows[0]?.total ?? 0),
    branches: Number(branchRes.rows[0]?.total ?? 0),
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
      const nextPlan = remote.valid ? remote.plan : comp.license_plan;
      const nextExpires = remote.valid ? remote.expiresAt : comp.license_expires_at;
      const nextMaxEmp = remote.valid ? remote.maxEmployees : comp.max_employees;
      const nextMaxBranch = remote.valid ? remote.maxBranches : comp.max_branches;

      await query(
        `UPDATE hr_companies SET
           license_status = $1,
           license_plan = $2,
           license_expires_at = $3,
           max_employees = $4,
           max_branches = $5,
           license_verified_at = NOW()
         WHERE id = $6`,
        [nextStatus, nextPlan, nextExpires, nextMaxEmp, nextMaxBranch, companyId]
      );

      comp.license_status = nextStatus;
      comp.license_plan = nextPlan;
      comp.license_expires_at = nextExpires;
      comp.max_employees = nextMaxEmp;
      comp.max_branches = nextMaxBranch;
    } catch {
      // Offline Grace Period: หากติดต่อ Supabase Master ไม่ได้ชั่วคราว ให้ใช้ Cache ล่าสุดต่อได้
    }
  }

  const isExpired = Boolean(
    comp.license_expires_at && new Date(comp.license_expires_at).getTime() < now
  );
  const valid = comp.license_status === 'ACTIVE' && !isExpired;

  return {
    valid,
    status: isExpired ? 'EXPIRED' : ((comp.license_status || 'UNLICENSED') as LicenseStatus['status']),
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
    throw new Error(
      `เกินโควตาพนักงานสูงสุดตามแพ็กเกจ (${guard.usage.employees}/${guard.maxEmployees} คน) กรุณาอัปเกรด License`
    );
  }
}

export async function assertBranchQuota(companyId: string) {
  const guard = await assertLicenseActive(companyId);
  if (guard.usage.branches >= guard.maxBranches) {
    throw new Error(
      `เกินโควตาสาขาสูงสุดตามแพ็กเกจ (${guard.usage.branches}/${guard.maxBranches} สาขา) กรุณาอัปเกรด License`
    );
  }
}
