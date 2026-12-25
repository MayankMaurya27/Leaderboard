import { json } from '@sveltejs/kit';
import { verifyHmacSha256 } from '$lib/server/auth';
import { evaluatePrAndStoreProvisional } from '$lib/server/evaluator';
import type { RequestHandler } from './$types';

const ALLOWED_ACTIONS = new Set(['opened', 'reopened', 'synchronize', 'ready_for_review']);

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.db) return json({ ok: false, error: 'Database unavailable.' }, { status: 503 });
	const secret = process.env.GITHUB_WEBHOOK_SECRET?.trim() ?? '';
	if (!secret) return json({ ok: false, error: 'Webhook secret not configured.' }, { status: 503 });

	const rawBody = new Uint8Array(await request.arrayBuffer());
	if (rawBody.byteLength > 2 * 1024 * 1024) {
		return json({ ok: false, error: 'Payload too large.' }, { status: 413 });
	}
	if (!verifyHmacSha256(rawBody, request.headers.get('x-hub-signature-256'), secret)) {
		return json({ ok: false, error: 'Invalid signature.' }, { status: 401 });
	}

	const eventType = request.headers.get('x-github-event') ?? 'unknown';
	const deliveryId = request.headers.get('x-github-delivery') ?? locals.requestId;

	let payload: Record<string, unknown>;
	try {
		payload = JSON.parse(new TextDecoder().decode(rawBody)) as Record<string, unknown>;
	} catch {
		return json({ ok: false, error: 'Invalid JSON.' }, { status: 400 });
	}

	const action = typeof payload.action === 'string' ? payload.action : null;
	const repoObj = payload.repository as Record<string, unknown> | undefined;
	const prObj = payload.pull_request as Record<string, unknown> | undefined;
	const repoFullName = typeof repoObj?.full_name === 'string' ? repoObj.full_name.toLowerCase() : null;
	const prNumber = typeof prObj?.number === 'number' ? prObj.number : null;
	const prUrl = typeof prObj?.html_url === 'string' ? prObj.html_url : null;
	const headSha =
		typeof (prObj?.head as Record<string, unknown> | undefined)?.sha === 'string'
			? String((prObj?.head as Record<string, unknown>).sha)
			: null;

	const ins = await locals.db.query<{ id: string }>(
		`INSERT INTO jp_webhook_events (delivery_id, source, event_type, action, repo_full_name, pr_number, pr_url, head_sha, request_id, status)
		 VALUES ($1, 'github', $2, $3, $4, $5, $6, $7, $8, 'received')
		 ON CONFLICT (delivery_id) DO NOTHING
		 RETURNING id::text`,
		[deliveryId, eventType, action, repoFullName, prNumber, prUrl, headSha, locals.requestId]
	);
	if (ins.rows.length === 0) {
		return json({ ok: true, status: 'duplicate', deliveryId }, { status: 200 });
	}
	const eventId = ins.rows[0].id;

	if (eventType !== 'pull_request' || !action || !ALLOWED_ACTIONS.has(action) || !prUrl) {
		await locals.db.query(
			`UPDATE jp_webhook_events SET status = 'ignored', processed_at = now() WHERE id = $1`,
			[eventId]
		);
		return json({ ok: true, status: 'ignored', deliveryId, eventType, action }, { status: 200 });
	}

	try {
		const result = await evaluatePrAndStoreProvisional(locals.db, {
			prUrl,
			source: 'webhook_ai',
			idempotencyKey: `gh:${repoFullName}:${prNumber}:${headSha ?? deliveryId}`
		});
		await locals.db.query(
			`UPDATE jp_webhook_events SET status = 'processed', processed_at = now() WHERE id = $1`,
			[eventId]
		);
		return json({ ok: true, status: 'processed', deliveryId, evaluation: result }, { status: 200 });
	} catch (err) {
		const msg = err instanceof Error ? err.message.slice(0, 300) : 'EVAL_FAILED';
		await locals.db.query(
			`UPDATE jp_webhook_events SET status = 'failed', error_summary = $1, processed_at = now() WHERE id = $2`,
			[msg, eventId]
		);
		return json({ ok: true, status: 'queued_failed', deliveryId, error: msg }, { status: 200 });
	}
};

