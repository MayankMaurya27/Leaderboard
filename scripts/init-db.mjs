import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
	console.error('Missing DATABASE_URL environment variable.');
	process.exit(1);
}

const sqlPath = path.resolve(process.cwd(), 'db/001_init.sql');
const sqlText = fs.readFileSync(sqlPath, 'utf8');

const client = new pg.Client({ connectionString: dbUrl });
await client.connect();
try {
	await client.query(sqlText);
	console.log('Initialized jp_* tables successfully.');
} finally {
	await client.end();
}

