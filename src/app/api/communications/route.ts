import { NextRequest, NextResponse, after } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { sendPushToEmployee } from "@/lib/push";

let commTablesReady = false;
let commInitPromise: Promise<void> | null = null;
let lastApprovalSyncAt = 0;

async function ensureCommTables() {
  if (commTablesReady) return;
  if (commInitPromise) return commInitPromise;
  commInitPromise = (async () => {
    try {
      const chk = await query<{ cnt: number }>(`
        SELECT COUNT(*)::int AS cnt
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN ('warning_candidates', 'direct_messages', 'persistent_approvals', 'archived_approvals')
      `);
      if ((chk.rows[0]?.cnt ?? 0) >= 4) {
        commTablesReady = true;
        return;
      }
    } catch {
      // proceed
    }
    await query(`SELECT pg_advisory_lock(72839402)`);
    try {
      await query(`
        ALTER TABLE warning_rules
        ADD COLUMN IF NOT EXISTS max_break_hours INTEGER DEFAULT 1,
        ADD COLUMN IF NOT EXISTS max_break_minutes INTEGER DEFAULT 0
      `);

  await query(`
    CREATE TABLE IF NOT EXISTS warning_candidates (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      rule_id INTEGER REFERENCES warning_rules(id) ON DELETE SET NULL,
      violation_type VARCHAR(40) NOT NULL,
      violation_summary TEXT NOT NULL,
      details_json JSONB DEFAULT '{}'::jsonb,
      status VARCHAR(30) DEFAULT 'pending_hr',
      reviewed_by VARCHAR(150) DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS direct_messages (
      id SERIAL PRIMARY KEY,
      sender_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      attachment_label TEXT DEFAULT '',
      is_read BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_dm_receiver_unread ON direct_messages(receiver_id, is_read, id DESC);
    CREATE INDEX IF NOT EXISTS idx_dm_pair_created ON direct_messages(sender_id, receiver_id, created_at DESC);
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS persistent_approvals (
      id SERIAL PRIMARY KEY,
      ref_type VARCHAR(40) NOT NULL,
      ref_id INTEGER NOT NULL,
      requester_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      assignee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      target_role VARCHAR(30) DEFAULT 'hr',
      title VARCHAR(250) NOT NULL,
      summary TEXT NOT NULL,
      status VARCHAR(30) DEFAULT 'pending',
      resolved_by VARCHAR(150) DEFAULT '',
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(ref_type, ref_id)
    )
  `);

      await query(`
        CREATE TABLE IF NOT EXISTS archived_approvals (
          id SERIAL PRIMARY KEY,
          archive_code VARCHAR(60) UNIQUE NOT NULL,
          doc_category VARCHAR(50) NOT NULL,
          employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          title VARCHAR(250) NOT NULL,
          details TEXT NOT NULL,
          decision VARCHAR(30) NOT NULL,
          approved_by VARCHAR(150) NOT NULL,
          approved_by_role VARCHAR(30) NOT NULL,
          snapshot_json JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
      commTablesReady = true;
    } finally {
      await query(`SELECT pg_advisory_unlock(72839402)`).catch(() => {});
    }
  })();
  try {
    await commInitPromise;
  } catch (err) {
    commInitPromise = null;
    throw err;
  }
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureCommTables();

    const userId = Number(req.nextUrl.searchParams.get("userId") || 0);
    const peerId = Number(req.nextUrl.searchParams.get("peerId") || 0);

    const now = Date.now();
    if (now - lastApprovalSyncAt > 25_000) {
      lastApprovalSyncAt = now;
      await Promise.all([
        query(`
          INSERT INTO persistent_approvals (ref_type, ref_id, requester_id, assignee_id, target_role, title, summary, status)
          SELECT 'leave', lr.id, lr.employee_id, e.manager_id, 'hr',
                 'คำขอลา / WFH รออนุมัติ',
                 COALESCE(e.full_name, '') || ' • ' || COALESCE(lr.reason, '') || ' (' || lr.start_date::text || ')',
                 'pending'
          FROM leave_requests lr
          JOIN employees e ON lr.employee_id = e.id
          WHERE lr.status = 'pending'
          ON CONFLICT (ref_type, ref_id) DO NOTHING
        `),
        query(`
          INSERT INTO persistent_approvals (ref_type, ref_id, requester_id, assignee_id, target_role, title, summary, status)
          SELECT 'overtime', ot.id, ot.employee_id, e.manager_id, 'hr',
                 'คำขอทำล่วงเวลา (OT) รออนุมัติ',
                 COALESCE(e.full_name, '') || ' • ' || ot.hours::text || ' ชม. (' || COALESCE(ot.reason, '') || ')',
                 'pending'
          FROM overtime_requests ot
          JOIN employees e ON ot.employee_id = e.id
          WHERE ot.status = 'pending'
          ON CONFLICT (ref_type, ref_id) DO NOTHING
        `),
      ]);
    }

    const light = req.nextUrl.searchParams.get("light") === "1";
    const badgeOnly = req.nextUrl.searchParams.get("badge") === "1";

    const userRes = userId
      ? await query(`SELECT id, role FROM employees WHERE id = $1`, [userId])
      : { rows: [] };
    const currentUser = userRes.rows[0] || null;
    const isHrOrAdmin = currentUser?.role === "hr" || currentUser?.role === "admin";

    const [
      contactsRes,
      messagesRes,
      unreadRes,
      pendingTasksRes,
      notificationsRes,
      candidatesRes,
      archivesRes,
      latestIncomingRes,
    ] = await Promise.all([
      badgeOnly
        ? Promise.resolve({ rows: [] })
        : userId
        ? query(
            `SELECT e.id, e.emp_code, e.full_name, e.nickname, e.phone, e.role, e.position, e.avatar_color,
                    e.profile_photo_url, e.manager_id, d.name AS department_name,
                    lm.last_message_at
             FROM employees e
             LEFT JOIN departments d ON e.department_id = d.id
             LEFT JOIN (
               SELECT CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END AS peer_id,
                      MAX(created_at) AS last_message_at
               FROM direct_messages
               WHERE sender_id = $1 OR receiver_id = $1
               GROUP BY 1
             ) lm ON lm.peer_id = e.id
             WHERE e.status != 'resigned'
             ORDER BY lm.last_message_at DESC NULLS LAST, e.role DESC, e.full_name ASC`,
            [userId]
          )
        : query(
            `SELECT e.id, e.emp_code, e.full_name, e.nickname, e.phone, e.role, e.position, e.avatar_color,
                    e.profile_photo_url, e.manager_id, d.name AS department_name
             FROM employees e
             LEFT JOIN departments d ON e.department_id = d.id
             WHERE e.status != 'resigned'
             ORDER BY e.role DESC, e.full_name ASC`
          ),
      !badgeOnly && userId && peerId
        ? query(
            `SELECT dm.*, s.full_name AS sender_name, s.nickname AS sender_nickname,
                    r.full_name AS receiver_name, r.nickname AS receiver_nickname
             FROM direct_messages dm
             JOIN employees s ON dm.sender_id = s.id
             JOIN employees r ON dm.receiver_id = r.id
             WHERE (dm.sender_id = $1 AND dm.receiver_id = $2)
                OR (dm.sender_id = $2 AND dm.receiver_id = $1)
             ORDER BY dm.created_at ASC LIMIT 120`,
            [userId, peerId]
          )
        : Promise.resolve({ rows: [] }),
      userId
        ? query(
            `SELECT sender_id, COUNT(*)::int AS cnt
             FROM direct_messages
             WHERE receiver_id = $1 AND is_read = FALSE
             GROUP BY sender_id`,
            [userId]
          )
        : Promise.resolve({ rows: [] }),
      userId
        ? query(
            `SELECT pa.*, e.full_name AS requester_name, e.emp_code AS requester_code, e.phone AS requester_phone
             FROM persistent_approvals pa
             JOIN employees e ON pa.requester_id = e.id
             WHERE pa.status = 'pending'
               AND (pa.assignee_id = $1 OR ($2 = TRUE))
             ORDER BY pa.created_at ASC`,
            [userId, isHrOrAdmin]
          )
        : Promise.resolve({ rows: [] }),
      userId
        ? query(
            isHrOrAdmin
              ? `SELECT * FROM notifications ORDER BY created_at DESC LIMIT 30`
              : `SELECT * FROM notifications WHERE employee_id IS NULL OR employee_id = $1 ORDER BY created_at DESC LIMIT 25`,
            isHrOrAdmin ? [] : [userId]
          )
        : Promise.resolve({ rows: [] }),
      light
        ? Promise.resolve({ rows: [] })
        : query(
            `SELECT wc.*, e.full_name, e.emp_code, e.phone, d.name AS department_name
             FROM warning_candidates wc
             JOIN employees e ON wc.employee_id = e.id
             LEFT JOIN departments d ON e.department_id = d.id
             WHERE wc.status = 'pending_hr'
             ORDER BY wc.created_at DESC`
          ),
      light
        ? Promise.resolve({ rows: [] })
        : query(
            `SELECT aa.*, e.full_name, e.emp_code, d.name AS department_name
             FROM archived_approvals aa
             JOIN employees e ON aa.employee_id = e.id
             LEFT JOIN departments d ON e.department_id = d.id
             ORDER BY aa.created_at DESC LIMIT 200`
          ),
      userId
        ? query(
            `SELECT dm.id, dm.sender_id, dm.message, dm.created_at, s.full_name AS sender_name
             FROM direct_messages dm
             JOIN employees s ON dm.sender_id = s.id
             WHERE dm.receiver_id = $1
             ORDER BY dm.id DESC LIMIT 1`,
            [userId]
          )
        : Promise.resolve({ rows: [] }),
    ]);

    return NextResponse.json({
      ok: true,
      contacts: contactsRes.rows,
      messages: messagesRes.rows,
      unreadBySender: unreadRes.rows,
      pendingTasks: pendingTasksRes.rows,
      notifications: notificationsRes.rows,
      warningCandidates: candidatesRes.rows,
      archivedApprovals: archivesRes.rows,
      latestIncomingMessage: latestIncomingRes.rows[0] || null,
    });
  } catch (error) {
    console.error("Communications GET error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load communications" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureCommTables();
    const body = await req.json();
    const { action } = body;

    if (action === "send_message") {
      const { senderId, receiverId, message, attachmentLabel = "" } = body;
      if (!senderId || !receiverId || !String(message || "").trim()) {
        return NextResponse.json({ ok: false, error: "กรุณาระบุข้อความ" }, { status: 400 });
      }
      const res = await query(
        `INSERT INTO direct_messages (sender_id, receiver_id, message, attachment_label)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [Number(senderId), Number(receiverId), String(message).trim(), attachmentLabel]
      );
      const senderRes = await query(`SELECT full_name FROM employees WHERE id = $1`, [Number(senderId)]);
      const senderName = senderRes.rows[0]?.full_name || `พนักงาน #${senderId}`;
      after(async () => {
        await sendPushToEmployee(Number(receiverId), {
          title: `ข้อความใหม่จาก ${senderName} 💬`,
          body: `[แชต & โทรด่วน] ${String(message).trim().slice(0, 100)}`,
          url: `/?tab=attendance&comms=chat&peerId=${Number(senderId)}`,
        });
      });
      return NextResponse.json({ ok: true, message: res.rows[0] });
    }

    if (action === "mark_chat_read") {
      const { userId, peerId } = body;
      await query(
        `UPDATE direct_messages SET is_read = TRUE WHERE receiver_id = $1 AND sender_id = $2 AND is_read = FALSE`,
        [Number(userId), Number(peerId)]
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "decide_warning_candidate") {
      const { candidateId, decision, reviewedBy = "ฝ่ายบุคคล (HR)", customTitle, customBody } = body;
      const candRes = await query(`SELECT * FROM warning_candidates WHERE id = $1`, [Number(candidateId)]);
      if (candRes.rows.length === 0) {
        return NextResponse.json({ ok: false, error: "ไม่พบรายการแจ้งเตือน" }, { status: 404 });
      }
      const cand = candRes.rows[0];

      if (decision === "send_warning") {
        const docNum = `WARN-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(
          1000 + Math.random() * 9000
        )}`;
        const title =
          customTitle ||
          (cand.violation_type === "break_overtime"
            ? "หนังสือแจ้งเตือนการใช้เวลาพักเกินกำหนด"
            : "หนังสือแจ้งเตือนการมาปฏิบัติงานสายเกินกำหนด");
        const noticeBody =
          customBody ||
          `ตามระเบียบข้อบังคับของบริษัทฯ ${cand.violation_summary} จึงออกหนังสือแจ้งเตือนฉบับนี้เพื่อให้ท่านปรับปรุงและปฏิบัติตามเวลาที่กำหนดอย่างเคร่งครัด`;

        await query(
          `INSERT INTO warning_notices (doc_number, employee_id, rule_id, title, body, trigger_summary, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending_ack')`,
          [docNum, cand.employee_id, cand.rule_id, title, noticeBody, cand.violation_summary]
        );
        await query(
          `UPDATE warning_candidates SET status = 'sent_warning', reviewed_by = $1 WHERE id = $2`,
          [reviewedBy, Number(candidateId)]
        );
        await sendPushToEmployee(Number(cand.employee_id), {
          title: `⚠️ ${title}`,
          body: "กรุณาเปิดดูและกดรับทราบหนังสือแจ้งเตือนในแอป HRPay Pulse",
          url: "/?tab=selfservice&sub=warnings",
        });
      } else {
        await query(
          `UPDATE warning_candidates SET status = 'dismissed', reviewed_by = $1 WHERE id = $2`,
          [reviewedBy, Number(candidateId)]
        );
      }

      return NextResponse.json({ ok: true });
    }

    if (action === "resolve_and_archive") {
      const {
        persistentId,
        refType,
        refId,
        employeeId,
        docCategory,
        title,
        details,
        decision = "approved",
        approvedBy,
        approvedByRole = "hr",
      } = body;

      if (refType === "leave" && refId) {
        await query(`UPDATE leave_requests SET status = $1 WHERE id = $2`, [decision, Number(refId)]);
      } else if (refType === "overtime" && refId) {
        await query(`UPDATE overtime_requests SET status = $1 WHERE id = $2`, [decision, Number(refId)]);
      } else if (refType === "expense" && refId) {
        await query(`UPDATE expense_claims SET status = $1 WHERE id = $2`, [decision, Number(refId)]);
      } else if (refType === "offsite" && refId) {
        await query(`UPDATE offsite_requests SET status = $1 WHERE id = $2`, [decision, Number(refId)]);
      }

      if (persistentId) {
        await query(
          `UPDATE persistent_approvals
           SET status = 'completed', resolved_by = $1, resolved_at = NOW()
           WHERE id = $2`,
          [approvedBy, Number(persistentId)]
        );
      } else if (refType && refId) {
        await query(
          `UPDATE persistent_approvals
           SET status = 'completed', resolved_by = $1, resolved_at = NOW()
           WHERE ref_type = $2 AND ref_id = $3`,
          [approvedBy, refType, Number(refId)]
        );
      }

      const archiveCode = `ARC-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(
        10000 + Math.random() * 90000
      )}`;

      const ins = await query(
        `INSERT INTO archived_approvals (
          archive_code, doc_category, employee_id, title, details, decision, approved_by, approved_by_role
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *`,
        [
          archiveCode,
          docCategory || refType || "general",
          Number(employeeId),
          title,
          details,
          decision,
          approvedBy,
          approvedByRole,
        ]
      );

      await sendPushToEmployee(Number(employeeId), {
        title: decision === "approved" ? `อนุมัติแล้ว: ${title} ✅` : `ไม่อนุมัติ: ${title} ❌`,
        body: String(details || "ตรวจสอบรายละเอียดได้ในแอป HRPay Pulse").slice(0, 100),
        url: "/?tab=employee",
      });

      return NextResponse.json({ ok: true, archive: ins.rows[0] });
    }

    if (action === "admin_delete_archive" || action === "admin_edit_archive") {
      const { actorRole, id, title, details } = body;
      if (actorRole !== "admin") {
        return NextResponse.json(
          {
            ok: false,
            error: "เอกสารอนุมัติที่จัดเก็บเข้าระบบแล้วถูกล็อกถาวร ไม่สามารถแก้ไขหรือลบได้ (อนุญาตเฉพาะ Admin เท่านั้น)",
          },
          { status: 403 }
        );
      }

      if (action === "admin_delete_archive") {
        await query(`DELETE FROM archived_approvals WHERE id = $1`, [Number(id)]);
      } else {
        await query(`UPDATE archived_approvals SET title = $1, details = $2 WHERE id = $3`, [
          title,
          details,
          Number(id),
        ]);
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Communications POST error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Operation failed" },
      { status: 500 }
    );
  }
}