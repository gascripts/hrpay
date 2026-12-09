import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { ensureDatabaseInitialized } from '@/lib/schema';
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
    await ensureDatabaseInitialized();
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
    await ensureDatabaseInitialized();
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

      const existing = await query<{ id: string; name: string }>(
        `SELECT id, name FROM hr_companies WHERE id = $1 LIMIT 1`,
        [companyId]
      );
      if (existing.rows.length === 0) {
        return NextResponse.json({ error: 'ไม่พบบริษัทนี้ในระบบ' }, { status: 404 });
      }

      const remote = await verifyRemoteLicense(cleanKey, companyId, existing.rows[0].name);
      if (!remote.valid) {
        return NextResponse.json({ error: remote.message }, { status: 403 });
      }

      await query(
        `UPDATE hr_companies SET
           license_key = $1,
           license_status = 'ACTIVE',
           license_plan = $2,
           license_expires_at = $3,
           max_employees = $4,
           max_branches = $5,
           license_verified_at = NOW(),
           updated_at = NOW()
         WHERE id = $6`,
        [cleanKey, remote.plan, remote.expiresAt, remote.maxEmployees, remote.maxBranches, companyId]
      );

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

      const usedKey = await query<{ id: string; name: string }>(
        `SELECT id, name FROM hr_companies WHERE UPPER(license_key) = $1 LIMIT 1`,
        [cleanKey]
      );
      if (usedKey.rows.length > 0) {
        return NextResponse.json(
          { error: `License Key นี้ถูกเปิดใช้งานกับบริษัท "${usedKey.rows[0].name}" ไปแล้ว` },
          { status: 409 }
        );
      }

      const dupSlug = await query<{ id: string }>(
        `SELECT id FROM hr_companies WHERE LOWER(slug) = $1 LIMIT 1`,
        [cleanSlug]
      );
      if (dupSlug.rows.length > 0) {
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

      await query(
        `INSERT INTO hr_companies (
           id, name, slug, license_key, license_status, license_plan,
           license_expires_at, max_employees, max_branches, license_verified_at
         ) VALUES (
           $1, $2, $3, $4, 'ACTIVE', $5, $6, $7, $8, NOW()
         )`,
        [
          newCompanyId,
          String(companyName).trim(),
          cleanSlug,
          cleanKey,
          remote.plan,
          remote.expiresAt,
          remote.maxEmployees,
          remote.maxBranches,
        ]
      );

      const defaultBranchId = `branch_${Date.now()}`;
      await query(
        `INSERT INTO hr_branches (id, company_id, branch_code, branch_name, is_active)
         VALUES ($1, $2, 'HQ', 'สำนักงานใหญ่', TRUE)`,
        [defaultBranchId, newCompanyId]
      );

      const adminEmpId = `emp_${Date.now()}`;
      await query(
        `INSERT INTO hr_employees (
           id, company_id, branch_id, employee_code, full_name,
           username, password, role, status
         ) VALUES (
           $1, $2, $3, 'ADMIN-001', $4, $5, $6, 'super_admin', 'ACTIVE'
         )`,
        [
          adminEmpId,
          newCompanyId,
          defaultBranchId,
          String(adminName || 'ผู้ดูแลระบบ').trim(),
          String(adminUsername).trim(),
          String(adminPassword),
        ]
      );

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
