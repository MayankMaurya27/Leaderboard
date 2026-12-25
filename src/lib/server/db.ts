import pg from 'pg';

let pool: pg.Pool | null = null;
let cachedUrl: string | null = null;

export function getDbPool(): pg.Pool | null {
	const url = process.env.DATABASE_URL?.trim();
	if (!url) return null;
	if (!pool || cachedUrl !== url) {
		pool = new pg.Pool({
			connectionString: url,
			max: 5,
			idleTimeoutMillis: 10_000,
			connectionTimeoutMillis: 10_000
		});
		cachedUrl = url;
	}
	return pool;
}

