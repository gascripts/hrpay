import { NextRequest, NextResponse } from "next/server";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";

let passkeyTablesReady = false;

async function ensurePasskeyTables() {
  if (passkeyTablesReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS employee_passkeys (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      credential_id TEXT UNIQUE NOT NULL,
      public_key TEXT NOT NULL,
      counter BIGINT NOT NULL DEFAULT 0,
      device_name TEXT NOT NULL DEFAULT 'Mobile Device',
      transports JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_used_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_passkey_emp ON employee_passkeys(employee_id);

    CREATE TABLE IF NOT EXISTS passkey_challenges (
      id SERIAL PRIMARY KEY,
      challenge_key TEXT UNIQUE NOT NULL,
      challenge TEXT NOT NULL,
      employee_id INTEGER,
      expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '5 minutes')
    );
  `);
  passkeyTablesReady = true;
}

function getRpConfig(req: NextRequest) {
  const rawHost = (
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.hostname
  )
    .split(",")[0]
    .trim();
  const isLocal =
    rawHost.includes("localhost") || rawHost.startsWith("127.0.0.1");
  const rawProto = (
    req.headers.get("x-forwarded-proto") || (isLocal ? "http" : "https")
  )
    .split(",")[0]
    .trim();
  const rpID = rawHost.split(":")[0];
  const origin = `${rawProto}://${rawHost}`;
  return { rpID, origin, rpName: "HRPay Pulse" };
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensurePasskeyTables();

    const body = await req.json();
    const { action } = body;
    const { rpID, origin, rpName } = getRpConfig(req);

    // 1. ดูรายการเครื่อง/ลายนิ้วมือที่ผูกไว้ของพนักงาน
    if (action === "list") {
      const employeeId = Number(body.employeeId || 0);
      if (!employeeId) {
        return NextResponse.json(
          { ok: false, error: "Missing employeeId" },
          { status: 400 }
        );
      }
      const res = await query(
        `SELECT id, credential_id, device_name, created_at, last_used_at
         FROM employee_passkeys WHERE employee_id = $1 ORDER BY created_at DESC`,
        [employeeId]
      );
      return NextResponse.json({ ok: true, passkeys: res.rows });
    }

    // 2. ลบเครื่อง/ลายนิ้วมือที่ผูกไว้
    if (action === "delete") {
      const id = Number(body.id || 0);
      const employeeId = Number(body.employeeId || 0);
      if (!id || !employeeId) {
        return NextResponse.json(
          { ok: false, error: "Missing id or employeeId" },
          { status: 400 }
        );
      }
      await query(
        `DELETE FROM employee_passkeys WHERE id = $1 AND employee_id = $2`,
        [id, employeeId]
      );
      return NextResponse.json({ ok: true });
    }

    // 3. เริ่มลงทะเบียนลายนิ้วมือบนมือถือ/อุปกรณ์ (ต้องล็อกอินด้วย PIN เข้ามาก่อน)
    if (action === "register_options") {
      const employeeId = Number(body.employeeId || 0);
      const empRes = await query(
        `SELECT id, emp_code, full_name, status, employment_status, allow_fingerprint FROM employees WHERE id = $1`,
        [employeeId]
      );
      if (empRes.rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "ไม่พบข้อมูลพนักงาน" },
          { status: 404 }
        );
      }
      const emp = empRes.rows[0];
      if (emp.status === "resigned" || emp.employment_status === "resigned") {
        return NextResponse.json(
          { ok: false, error: "บัญชีพนักงานนี้พ้นสภาพแล้ว" },
          { status: 403 }
        );
      }
      if (emp.allow_fingerprint === false) {
        return NextResponse.json(
          { ok: false, error: "HR ยังไม่อนุญาตให้พนักงานคนนี้ลงทะเบียนลายนิ้วมือ กรุณาติดต่อฝ่ายบุคคล" },
          { status: 403 }
        );
      }

      const existingRes = await query(
        `SELECT credential_id FROM employee_passkeys WHERE employee_id = $1`,
        [employeeId]
      );

      const options = await generateRegistrationOptions({
        rpName,
        rpID,
        userName: String(emp.emp_code),
        userDisplayName: String(emp.full_name),
        attestationType: "none",
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "preferred",
        },
        excludeCredentials: existingRes.rows.map((r) => ({
          id: String(r.credential_id),
        })),
      });

      const challengeKey = `reg_${employeeId}`;
      await query(`DELETE FROM passkey_challenges WHERE expires_at <= NOW()`);
      await query(
        `INSERT INTO passkey_challenges (challenge_key, challenge, employee_id, expires_at)
         VALUES ($1, $2, $3, NOW() + INTERVAL '5 minutes')
         ON CONFLICT (challenge_key) DO UPDATE SET challenge = $2, expires_at = NOW() + INTERVAL '5 minutes'`,
        [challengeKey, options.challenge, employeeId]
      );

      return NextResponse.json({ ok: true, options });
    }

    // 4. ยืนยันการลงทะเบียนลายนิ้วมือ
    if (action === "register_verify") {
      const employeeId = Number(body.employeeId || 0);
      const deviceName = String(body.deviceName || "มือถือ / อุปกรณ์นี้").slice(
        0,
        120
      );
      const challengeKey = `reg_${employeeId}`;

      const chRes = await query(
        `SELECT challenge FROM passkey_challenges WHERE challenge_key = $1 AND expires_at > NOW()`,
        [challengeKey]
      );
      if (chRes.rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "หมดเวลายืนยัน กรุณากดลงทะเบียนใหม่อีกครั้ง" },
          { status: 400 }
        );
      }

      const verification = await verifyRegistrationResponse({
        response: body.response,
        expectedChallenge: chRes.rows[0].challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      });

      if (!verification.verified || !verification.registrationInfo) {
        return NextResponse.json(
          { ok: false, error: "ยืนยันลายนิ้วมือไม่สำเร็จ" },
          { status: 400 }
        );
      }

      const { credential } = verification.registrationInfo;
      const publicKeyBase64 = Buffer.from(credential.publicKey).toString(
        "base64"
      );

      await query(
        `INSERT INTO employee_passkeys (employee_id, credential_id, public_key, counter, device_name, transports)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (credential_id) DO UPDATE SET counter = $4, device_name = $5`,
        [
          employeeId,
          credential.id,
          publicKeyBase64,
          credential.counter,
          deviceName,
          JSON.stringify(credential.transports || []),
        ]
      );
      await query(`DELETE FROM passkey_challenges WHERE challenge_key = $1`, [
        challengeKey,
      ]);

      return NextResponse.json({ ok: true });
    }

    // 5. ขอ Challenge สำหรับ "เข้าสู่ระบบ" หรือ "ยืนยันตอนลงเวลา"
    if (action === "auth_options") {
      const identifier = String(body.identifier || "").trim();
      const employeeId = Number(body.employeeId || 0);

      let targetEmpId = employeeId;
      if (!targetEmpId && identifier) {
        const empRes = await query(
          `SELECT id FROM employees WHERE LOWER(emp_code) = LOWER($1) OR LOWER(email) = LOWER($1) LIMIT 1`,
          [identifier]
        );
        if (empRes.rows.length > 0) targetEmpId = Number(empRes.rows[0].id);
      }

      const keysRes = targetEmpId
        ? await query(
            `SELECT credential_id FROM employee_passkeys WHERE employee_id = $1`,
            [targetEmpId]
          )
        : { rows: [] };

      if (targetEmpId && keysRes.rows.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "บัญชีนี้ยังไม่ได้ผูกสแกนนิ้วมือ กรุณาเข้าสู่ระบบด้วย PIN แล้วไปเปิดใช้งานในหน้าโปรไฟล์",
          },
          { status: 404 }
        );
      }

      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: "required",
        allowCredentials: keysRes.rows.map((r) => ({
          id: String(r.credential_id),
        })),
      });

      const challengeKey = `auth_${options.challenge.slice(0, 24)}`;
      await query(`DELETE FROM passkey_challenges WHERE expires_at <= NOW()`);
      await query(
        `INSERT INTO passkey_challenges (challenge_key, challenge, employee_id, expires_at)
         VALUES ($1, $2, $3, NOW() + INTERVAL '5 minutes')
         ON CONFLICT (challenge_key) DO UPDATE SET challenge = $2, expires_at = NOW() + INTERVAL '5 minutes'`,
        [challengeKey, options.challenge, targetEmpId || null]
      );

      return NextResponse.json({ ok: true, options, challengeKey });
    }

    // 6. ตรวจสอบลายนิ้วมือ (ใช้ได้ทั้ง Login และยืนยันตัวตนลงเวลา)
    if (action === "auth_verify") {
      const { challengeKey, response, expectedEmployeeId, mode } = body;
      const chRes = await query(
        `SELECT challenge FROM passkey_challenges WHERE challenge_key = $1 AND expires_at > NOW()`,
        [String(challengeKey || "")]
      );
      if (chRes.rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "หมดเวลายืนยัน กรุณาลองสแกนใหม่อีกครั้ง" },
          { status: 400 }
        );
      }

      const credId = String(response?.id || "");
      const keyRes = await query(
        `SELECT pk.*, e.status AS emp_status, e.employment_status, e.resign_effective_date
         FROM employee_passkeys pk
         JOIN employees e ON pk.employee_id = e.id
         WHERE pk.credential_id = $1 LIMIT 1`,
        [credId]
      );
      if (keyRes.rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "ไม่พบข้อมูลลายนิ้วมือนี้ในระบบ" },
          { status: 404 }
        );
      }

      const passkey = keyRes.rows[0];
      if (
        expectedEmployeeId &&
        Number(passkey.employee_id) !== Number(expectedEmployeeId)
      ) {
        return NextResponse.json(
          { ok: false, error: "ลายนิ้วมือไม่ตรงกับบัญชีที่กำลังใช้งาน" },
          { status: 403 }
        );
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const resignEff = passkey.resign_effective_date
        ? new Date(passkey.resign_effective_date).toISOString().slice(0, 10)
        : null;
      if (
        passkey.emp_status === "resigned" ||
        passkey.employment_status === "resigned" ||
        (resignEff && resignEff < todayIso)
      ) {
        return NextResponse.json(
          { ok: false, error: "บัญชีพนักงานนี้พ้นสภาพแล้ว" },
          { status: 403 }
        );
      }

      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: chRes.rows[0].challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: passkey.credential_id,
          publicKey: new Uint8Array(Buffer.from(passkey.public_key, "base64")),
          counter: Number(passkey.counter || 0),
          transports: passkey.transports || [],
        },
      });

      if (!verification.verified) {
        return NextResponse.json(
          { ok: false, error: "ยืนยันลายนิ้วมือไม่ผ่าน" },
          { status: 401 }
        );
      }

      await query(
        `UPDATE employee_passkeys SET counter = $1, last_used_at = NOW() WHERE id = $2`,
        [verification.authenticationInfo.newCounter, passkey.id]
      );
      await query(`DELETE FROM passkey_challenges WHERE challenge_key = $1`, [
        String(challengeKey),
      ]);

      const empRes = await query(
        `SELECT e.*, d.name AS department_name, c.name AS company_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         LEFT JOIN companies c ON e.company_id = c.id
         WHERE e.id = $1`,
        [passkey.employee_id]
      );
      const emp = empRes.rows[0];

      if (mode !== "attendance" && emp) {
        await query(
          `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, new_data)
           VALUES ($1, 'auth', $2, 'LOGIN_PASSKEY', $3)`,
          [emp.full_name, String(emp.id), `Role: ${emp.role}`]
        );
      }

      return NextResponse.json({
        ok: true,
        verified: true,
        employee: emp,
      });
    }

    return NextResponse.json(
      { ok: false, error: "Invalid passkey action" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Passkey API error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Passkey error",
      },
      { status: 500 }
    );
  }
}
