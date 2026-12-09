import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import {
  ensureLicenseSchema,
  getCompanyLicenseGuard,
  verifyRemoteLicense,
} from '@/lib/license-guard';

function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// GET /api/license?companyId=xxx&refresh=1 -> เช็กสถานะ License และโควตาของบริษัท
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companyId = searchParams.get('companyId');
    const refresh = searchParams.get('refresh') === '1';

    if (!companyId) {
      return NextResponse.json({ error: 'กรุณาระบุ companyId' }, { status: 400 });
    }

    const status = await getCompanyLicenseGuard(companyId, refresh);
    return NextResponse.json({ success: true, license: status });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบ License ได้';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/license -> รองรับทั้ง activate (บริษัทเดิม) และ onboard (เปิดบริษัทใหม่)
export async function POST(req: NextRequest) {
  try {
    await ensureLicenseSchema();
    const body = await req.json();
    const {
      mode = 'activate',
      licenseKey,
      companyId,
      companyName,
      slug,
      adminName,
      adminUsername,
      adminPassword,
    } = body;

    if (!licenseKey || !String(licenseKey).trim()) {
      return NextResponse.json({ error: 'กรุณาระบุ License Key' }, { status: 400 });
    }

    const cleanKey = String(licenseKey).trim().toUpperCase();

    // โหมด 1: เปิดใช้งาน / ต่ออายุคีย์ให้บริษัทเดิม
    if (mode === 'activate') {
      if (!companyId) {
        return NextResponse.json({ error: 'ไม่พบรหัสบริษัท (companyId)' }, { status: 400 });
      }

      const existing = await sql`SELECT id, name FROM companies WHERE id = ${companyId} LIMIT 1`;
      if (existing.length === 0) {
        return NextResponse.json({ error: 'ไม่พบบริษัทนี้ในระบบ' }, { status: 404 });
      }

      const remote = await verifyRemoteLicense(cleanKey, companyId, existing[0].name);
      if (!remote.valid) {
        return NextResponse.json({ error: remote.message }, { status: 403 });
      }

      await sql`
        UPDATE companies SET
          license_key = ${cleanKey},
          license_status = 'ACTIVE',
          license_plan = ${remote.plan},
          license_expires_at = ${remote.expiresAt},
          max_employees = ${remote.maxEmployees},
          max_branches = ${remote.maxBranches},
          license_verified_at = NOW()
        WHERE id = ${companyId}
      `;

      const status = await getCompanyLicenseGuard(companyId, false);
      return NextResponse.json({ success: true, license: status });
    }

    // โหมด 2: Onboarding บริษัทใหม่จาก License Key พร้อมสร้าง URL /c/[slug] และ Admin แรก
    if (mode === 'onboard') {
      const cleanSlug = normalizeSlug(String(slug || ''));
      if (!companyName || !cleanSlug || !adminUsername || !adminPassword) {
        return NextResponse.json(
          { error: 'กรุณากรอกชื่อบริษัท รหัสลิงก์ (Slug) ชื่อผู้ใช้ และรหัสผ่านผู้ดูแลระบบให้ครบถ้วน' },
          { status: 400 }
        );
      }

      const usedKey = await sql`
        SELECT id, name FROM companies WHERE UPPER(license_key) = ${cleanKey} LIMIT 1
      `;
      if (usedKey.length > 0) {
        return NextResponse.json(
          { error: `License Key นี้ถูกเปิดใช้งานกับบริษัท "${usedKey[0].name}" ไปแล้ว` },
          { status: 409 }
        );
      }

      const dupSlug = await sql`
        SELECT id FROM companies WHERE LOWER(slug) = ${cleanSlug} LIMIT 1
      `;
      if (dupSlug.length > 0) {
        return NextResponse.json(
          { error: `รหัสลิงก์ /c/${cleanSlug} ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น` },
          { status: 409 }
        );
      }

      const newCompanyId = `comp_${Date.now()}`;
      const remote = await verifyRemoteLicense(cleanKey, newCompanyId, String(companyName));
      if (!remote.valid) {
        return NextResponse.json({ error: remote.message }, { status: 403 });
      }

      await sql`
        INSERT INTO companies (
          id, name, slug, license_key, license_status, license_plan,
          license_expires_at, max_employees, max_branches, license_verified_at
        ) VALUES (
          ${newCompanyId}, ${String(companyName).trim()}, ${cleanSlug}, ${cleanKey},
          'ACTIVE', ${remote.plan}, ${remote.expiresAt},
          ${remote.maxEmployees}, ${remote.maxBranches}, NOW()
        )
      `;

      const defaultBranchId = `branch_${Date.now()}`;
      await sql`
        INSERT INTO branches (id, company_id, name)
        VALUES (${defaultBranchId}, ${newCompanyId}, 'สำนักงานใหญ่')
      `;

      const adminEmpId = `emp_${Date.now()}`;
      await sql`
        INSERT INTO employees (
          id, company_id, branch_id, employee_code, full_name,
          username, password_hash, role, status
        ) VALUES (
          ${adminEmpId}, ${newCompanyId}, ${defaultBranchId}, 'ADMIN-001',
          ${String(adminName || 'ผู้ดูแลระบบ').trim()},
          ${String(adminUsername).trim()}, ${String(adminPassword)},
          'ADMIN', 'ACTIVE'
        )
      `;

      return NextResponse.json({
        success: true,
        companyId: newCompanyId,
        slug: cleanSlug,
        loginUrl: `/c/${cleanSlug}`,
        license: remote,
      });
    }

    return NextResponse.json({ error: 'ไม่รองรับโหมดการทำงานนี้' }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการตั้งค่า License';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
