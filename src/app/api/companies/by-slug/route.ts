import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { ensureLicenseSchema } from '@/lib/license-guard';

// GET /api/companies/by-slug?slug=acme -> ดึงข้อมูลบริษัทจาก Path URL /c/[companySlug]
export async function GET(req: NextRequest) {
  try {
    await ensureLicenseSchema();
    const { searchParams } = new URL(req.url);
    const slug = String(searchParams.get('slug') || '').trim().toLowerCase();

    if (!slug) {
      return NextResponse.json({ error: 'กรุณาระบุ slug ของบริษัท' }, { status: 400 });
    }

    const rows = await sql`
      SELECT id, name, slug, logo_url, license_status, license_plan, license_expires_at
      FROM companies
      WHERE LOWER(slug) = ${slug}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบบริษัทตามลิงก์นี้' }, { status: 404 });
    }

    return NextResponse.json({ success: true, company: rows[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาด';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
