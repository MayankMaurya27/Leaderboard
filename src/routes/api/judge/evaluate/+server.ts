import { json } from '@sveltejs/kit';
import { requireJudgeApi } from '$lib/server/auth';
import { evaluatePrAndStoreProvisional } from '$lib/server/evaluator';
import { aiJudgeRequestSchema } from '$lib/validation';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	requireJudgeApi(locals);
	if (!locals.db) return json({ ok: false, error: 'Database unavailable.' }, { status: 503 });

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
	}

	const parsed = aiJudgeRequestSchema.safeParse(body);
	if (!parsed.success) {
		return json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' }, { status: 400 });
	}

	try {
		const res = await evaluatePrAndStoreProvisional(locals.db, {
			...parsed.data,
			teamId: parsed.data.teamId || undefined,
			challengeId: parsed.data.challengeId || undefined,
			issueKey: parsed.data.issueKey || undefined,
			source: 'ai_gemini'
		});
		return json({ ok: true, ...res }, { status: res.deduplicated ? 200 : 201 });
	} catch (err) {
		return json(
			{ ok: false, error: err instanceof Error ? err.message : 'Evaluation failed.' },
			{ status: 502 }
		);
	}
};

