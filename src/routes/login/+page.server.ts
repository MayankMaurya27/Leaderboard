import { fail, redirect } from '@sveltejs/kit';
import { createSession, verifyRolePassword } from '$lib/server/auth';
import { loginSchema } from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

function safeNext(raw: string | null): string {
	if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/judge';
	return raw;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) {
		throw redirect(303, locals.user.role === 'admin' ? '/admin' : '/judge');
	}
	return { next: safeNext(url.searchParams.get('next')) };
};

export const actions: Actions = {
	default: async ({ request, locals, cookies }) => {
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const fd = await request.formData();
		const parsed = loginSchema.safeParse({
			role: fd.get('role'),
			password: fd.get('password'),
			label: fd.get('label') || (fd.get('role') === 'admin' ? 'Admin' : 'Judge')
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid login input.' });
		}
		if (!verifyRolePassword(parsed.data.role, parsed.data.password)) {
			return fail(401, { error: 'Invalid credentials.' });
		}
		await createSession(locals.db, cookies, parsed.data.role, parsed.data.label);
		const next = safeNext(String(fd.get('next') ?? ''));
		throw redirect(303, parsed.data.role === 'admin' && next === '/judge' ? '/admin' : next);
	}
};

