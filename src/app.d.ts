import type { Pool } from 'pg';

export type SessionUser = {
	role: 'admin' | 'judge';
	label: string;
};

declare global {
	namespace App {
		interface Locals {
			requestId: string;
			db: Pool | null;
			user: SessionUser | null;
		}
	}
}

export {};

