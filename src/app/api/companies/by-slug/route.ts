import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { ensureDatabaseInitialized } from '@/lib/schema';
import { ensureLicenseSchema } from '@/lib/license-guard';

// GET /api/companies/by-slug?slug=acme -> ดึงข้อมูลบริษัทจาก Path URL /c/[companySlug]
export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureLicenseSchema();

    const { searchParams } = new URL(req.url);
    const slug = String(searchParams.get('slug') || '').trim().toLowerCase();

    if (!slug) {
      return NextResponse.json({ error: 'กรุณาระบุ slug ของบริษัท' }, { status: 400 });
    }

    const { rows } = await query<{
      id: string;
      name: string;
      slug: string;
      logo_url: string | null;
      license_status: string | null;
      license_plan: string | null;
      license_expires_at: string | null;
    }>(
      `SELECT id, name, slug, logo_url, license_status, license_plan, license_expires_at
       FROM hr_companies
       WHERE LOWER(slug) = $1
       LIMIT 1`,
      [slug]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบบริษัทตามลิงก์นี้' }, { status: 404 });
    }

    return NextResponse.json({ success: true, company: rows[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาด';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
