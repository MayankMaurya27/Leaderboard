import { json } from '@sveltejs/kit';
import { verifyHmacSha256, verifySecretEqual } from '$lib/server/auth';
import { evaluatePrAndStoreProvisional } from '$lib/server/evaluator';
import { parseGitHubPrUrl } from '$lib/validation';
import type { RequestHandler } from './$types';

/**
 * Accepts signed PR evaluation requests from `.github/workflows/notify-pr-evaluation.yml`.
 * Supports `X-Signature-256` (EVALUATION_WEBHOOK_SECRET) and/or `Authorization: Bearer` (EVALUATION_AUTH_TOKEN).
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.db) return json({ ok: false, error: 'Database unavailable.' }, { status: 503 });

	const hmacSecret = process.env.EVALUATION_WEBHOOK_SECRET?.trim() ?? '';
	const bearerToken = process.env.EVALUATION_AUTH_TOKEN?.trim() ?? '';
	if (!hmacSecret && !bearerToken) {
		return json({ ok: false, error: 'Trigger auth secret not configured.' }, { status: 503 });
	}

	const rawBody = new Uint8Array(await request.arrayBuffer());
	if (rawBody.byteLength > 2 * 1024 * 1024) {
		return json({ ok: false, error: 'Payload too large.' }, { status: 413 });
	}

	const hmacOk = hmacSecret
		? verifyHmacSha256(rawBody, request.headers.get('x-signature-256'), hmacSecret)
		: false;
	const authHdr = request.headers.get('authorization') ?? '';
	const bearerOk =
		bearerToken && authHdr.startsWith('Bearer ')
			? verifySecretEqual(authHdr.slice(7).trim(), bearerToken)
			: false;

	if (!hmacOk && !bearerOk) {
		return json({ ok: false, error: 'Unauthorized webhook trigger.' }, { status: 401 });
	}

	let payload: Record<string, unknown>;
	try {
		payload = JSON.parse(new TextDecoder().decode(rawBody)) as Record<string, unknown>;
	} catch {
		return json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400 });
	}

	const requestId =
		typeof payload.request_id === 'string' && payload.request_id.trim()
			? payload.request_id.trim()
			: request.headers.get('x-request-id') ?? locals.requestId;
	const idempotencyKey =
		typeof payload.idempotency_key === 'string' && payload.idempotency_key.trim()
			? payload.idempotency_key.trim()
			: request.headers.get('x-idempotency-key') ?? requestId;
	const prUrl = typeof payload.pr_url === 'string' ? payload.pr_url.trim() : '';
	if (!parseGitHubPrUrl(prUrl)) {
		return json({ ok: false, error: 'Missing or invalid pr_url.', request_id: requestId }, { status: 400 });
	}

	const teamName = typeof payload.team_name === 'string' ? payload.team_name : undefined;
	const leaderName = typeof payload.leader_name === 'string' ? payload.leader_name : undefined;
	const issueKey = typeof payload.issue_key === 'string' ? payload.issue_key : undefined;

	const ins = await locals.db.query<{ id: string }>(
		`INSERT INTO jp_webhook_events (delivery_id, source, event_type, action, repo_full_name, pr_number, pr_url, request_id, status)
		 VALUES ($1, 'actions', 'pull_request', $2, $3, $4, $5, $6, 'received')
		 ON CONFLICT (delivery_id) DO NOTHING
		 RETURNING id::text`,
		[
			idempotencyKey,
			typeof payload.action === 'string' ? payload.action : 'opened',
			typeof payload.repository === 'string' ? payload.repository : null,
			typeof payload.pr_number === 'number' ? payload.pr_number : null,
			prUrl,
			requestId
		]
	);
	if (ins.rows.length === 0) {
		return json({ ok: true, status: 'duplicate', request_id: requestId, idempotency_key: idempotencyKey });
	}
	const eventId = ins.rows[0].id;

	try {
		const evaluation = await evaluatePrAndStoreProvisional(locals.db, {
			prUrl,
			teamName,
			leaderName,
			issueKey,
			source: 'webhook_ai',
			idempotencyKey: `actions:${idempotencyKey}`
		});
		await locals.db.query(
			`UPDATE jp_webhook_events SET status = 'processed', processed_at = now() WHERE id = $1`,
			[eventId]
		);
		return json({ ok: true, status: 'processed', request_id: requestId, evaluation });
	} catch (err) {
		const msg = err instanceof Error ? err.message.slice(0, 300) : 'EVAL_FAILED';
		await locals.db.query(
			`UPDATE jp_webhook_events SET status = 'failed', error_summary = $1, processed_at = now() WHERE id = $2`,
			[msg, eventId]
		);
		return json({ ok: false, status: 'failed', request_id: requestId, error: msg }, { status: 502 });
	}
};

