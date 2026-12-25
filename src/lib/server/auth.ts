import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { error, redirect, type Cookies } from '@sveltejs/kit';
import type { Pool } from 'pg';
import type { SessionUser } from '../../app';

export const SESSION_COOKIE_NAME = 'jp_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 hours

function sha256Hex(value: string): string {
	return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function verifySecretEqual(provided: string, expected: string): boolean {
	if (!provided || !expected) return false;
	const a = createHash('sha256').update(provided, 'utf8').digest();
	const b = createHash('sha256').update(expected, 'utf8').digest();
	return timingSafeEqual(a, b);
}

export function verifyHmacSha256(rawBody: Uint8Array, signatureHeader: string | null, secret: string): boolean {
	if (!signatureHeader || !secret) return false;
	if (!signatureHeader.startsWith('sha256=')) return false;
	const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
	return verifySecretEqual(signatureHeader.trim().toLowerCase(), expected.toLowerCase());
}

export function verifyRolePassword(role: 'admin' | 'judge', password: string): boolean {
	const adminPw = process.env.ADMIN_PASSWORD?.trim() ?? '';
	const judgePw = process.env.JUDGE_PASSWORD?.trim() ?? '';
	if (role === 'admin') return adminPw.length > 0 && verifySecretEqual(password, adminPw);
	return (
		(judgePw.length > 0 && verifySecretEqual(password, judgePw)) ||
		(adminPw.length > 0 && verifySecretEqual(password, adminPw))
	);
}

export async function createSession(
	db: Pool,
	cookies: Cookies,
	role: 'admin' | 'judge',
	actorLabel: string
): Promise<void> {
	const rawToken = randomBytes(32).toString('hex');
	const tokenHash = sha256Hex(rawToken);
	const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

	await db.query(
		`INSERT INTO jp_sessions (token_hash, role, actor_label, expires_at)
		 VALUES ($1, $2, $3, $4)`,
		[tokenHash, role, actorLabel.slice(0, 80), expiresAt]
	);

	cookies.set(SESSION_COOKIE_NAME, rawToken, {
		path: '/',
		httpOnly: true,
		secure: process.env.NODE_ENV === 'production',
		sameSite: 'lax',
		maxAge: SESSION_MAX_AGE_SECONDS
	});
}

export async function resolveSessionUser(db: Pool, cookies: Cookies): Promise<SessionUser | null> {
	const rawToken = cookies.get(SESSION_COOKIE_NAME);
	if (!rawToken || !/^[0-9a-f]{64}$/i.test(rawToken)) return null;

	const tokenHash = sha256Hex(rawToken);
	const res = await db.query<{ role: 'admin' | 'judge'; actor_label: string }>(
		`SELECT role, actor_label FROM jp_sessions
		 WHERE token_hash = $1 AND expires_at > now()
		 LIMIT 1`,
		[tokenHash]
	);
	const row = res.rows[0];
	if (!row) return null;
	return { role: row.role, label: row.actor_label };
}

export async function revokeSession(db: Pool, cookies: Cookies): Promise<void> {
	const rawToken = cookies.get(SESSION_COOKIE_NAME);
	if (rawToken && /^[0-9a-f]{64}$/i.test(rawToken)) {
		await db.query(`DELETE FROM jp_sessions WHERE token_hash = $1`, [sha256Hex(rawToken)]);
	}
	cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
}

export function requireJudgePage(locals: App.Locals, nextPath: string): SessionUser {
	if (!locals.user) {
		throw redirect(303, `/login?next=${encodeURIComponent(nextPath)}`);
	}
	return locals.user;
}

export function requireAdminPage(locals: App.Locals, nextPath: string): SessionUser {
	if (!locals.user) {
		throw redirect(303, `/login?next=${encodeURIComponent(nextPath)}`);
	}
	if (locals.user.role !== 'admin') {
		throw error(403, 'Admin role required.');
	}
	return locals.user;
}

export function requireJudgeApi(locals: App.Locals): SessionUser {
	if (!locals.user) {
		throw error(401, 'Authentication required.');
	}
	return locals.user;
}

