import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { getLineQuotaStatus } from "@/lib/line";

export async function GET() {
  try {
    await ensureDatabaseInitialized();
    const quota = await getLineQuotaStatus();
    const logsRes = await query(
      `SELECT l.*, e.full_name, e.emp_code
       FROM line_push_logs l
       LEFT JOIN employees e ON l.employee_id = e.id
       ORDER BY l.created_at DESC
       LIMIT 30`
    );

    return NextResponse.json({
      ok: true,
      ...quota,
      recentLogs: logsRes.rows,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load LINE quota" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { actorRole, notifyEmployeeMode, safetyCap } = body;

    if (actorRole !== "hr" && actorRole !== "admin") {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    if (notifyEmployeeMode) {
      await query(
        `UPDATE line_settings SET notify_employee_mode = $1, updated_at = NOW() WHERE id = 1`,
        [String(notifyEmployeeMode)]
      );
    }
    if (safetyCap !== undefined) {
      await query(
        `UPDATE line_settings SET safety_cap = $1, updated_at = NOW() WHERE id = 1`,
        [Math.max(0, Number(safetyCap) || 0)]
      );
    }

    const quota = await getLineQuotaStatus();
    return NextResponse.json({ ok: true, ...quota });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to update policy" },
      { status: 500 }
    );
  }
}
