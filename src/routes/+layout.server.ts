import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	return {
		user: locals.user,
		eventName: process.env.PUBLIC_EVENT_NAME ?? 'MANTRASTRA Round 2'
	};
};

