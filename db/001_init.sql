-- MANTRASTRA Separate Judge & Leaderboard Panel (Vercel)
-- Completely isolated `jp_*` tables — zero collision with existing MANTRASTRA schema.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS jp_teams (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	name text NOT NULL,
	slug text NOT NULL UNIQUE,
	leader_name text NOT NULL DEFAULT '',
	source_team_id text UNIQUE,
	is_active boolean NOT NULL DEFAULT true,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jp_challenges (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	order_index integer NOT NULL,
	issue_key text NOT NULL,
	title text NOT NULL,
	repo_url text,
	description text NOT NULL DEFAULT '',
	max_points numeric(10, 2) NOT NULL DEFAULT 100.00 CHECK (max_points > 0 AND max_points <= 10000),
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (order_index),
	UNIQUE (repo_url, issue_key)
);

CREATE TABLE IF NOT EXISTS jp_evaluations (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	team_id uuid NOT NULL REFERENCES jp_teams(id) ON DELETE RESTRICT,
	challenge_id uuid REFERENCES jp_challenges(id) ON DELETE SET NULL,
	issue_key text NOT NULL DEFAULT 'general',
	challenge_title text NOT NULL DEFAULT '',
	pr_url text,
	head_sha text,
	source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai_gemini', 'webhook_ai')),
	status text NOT NULL DEFAULT 'provisional' CHECK (status IN ('provisional', 'approved', 'rejected')),
	correctness_score numeric(10, 2) NOT NULL DEFAULT 0 CHECK (correctness_score >= 0),
	edge_cases_score numeric(10, 2) NOT NULL DEFAULT 0 CHECK (edge_cases_score >= 0),
	code_quality_score numeric(10, 2) NOT NULL DEFAULT 0 CHECK (code_quality_score >= 0),
	total_score numeric(10, 2) NOT NULL DEFAULT 0 CHECK (total_score >= 0),
	max_score numeric(10, 2) NOT NULL DEFAULT 100.00 CHECK (max_score > 0 AND max_score <= 10000),
	summary text NOT NULL DEFAULT '',
	rationale text NOT NULL DEFAULT '',
	evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
	idempotency_key text UNIQUE,
	reviewed_by text,
	reviewed_at timestamptz,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CHECK (total_score <= max_score)
);

CREATE INDEX IF NOT EXISTS idx_jp_evaluations_team_status ON jp_evaluations(team_id, status);
CREATE INDEX IF NOT EXISTS idx_jp_evaluations_status_created ON jp_evaluations(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jp_evaluations_pr_url ON jp_evaluations(lower(pr_url));

CREATE TABLE IF NOT EXISTS jp_leaderboard_settings (
	id integer PRIMARY KEY CHECK (id = 1),
	title text NOT NULL DEFAULT 'Mantrastra Round 2',
	is_visible boolean NOT NULL DEFAULT false,
	show_leader_name boolean NOT NULL DEFAULT true,
	last_published_at timestamptz,
	last_published_by text,
	last_hidden_at timestamptz,
	last_hidden_by text,
	updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO jp_leaderboard_settings (id, title, is_visible, show_leader_name)
VALUES (1, 'Mantrastra Round 2', false, true)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS jp_leaderboard_snapshots (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	version integer NOT NULL UNIQUE,
	is_current boolean NOT NULL DEFAULT false,
	rankings_snapshot jsonb NOT NULL,
	checksum_sha256 text NOT NULL,
	published_by text NOT NULL,
	published_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_jp_leaderboard_snapshots_current
	ON jp_leaderboard_snapshots(is_current) WHERE is_current = true;

CREATE TABLE IF NOT EXISTS jp_webhook_events (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	delivery_id text NOT NULL UNIQUE,
	source text NOT NULL,
	event_type text NOT NULL,
	action text,
	repo_full_name text,
	pr_number integer,
	pr_url text,
	head_sha text,
	request_id text,
	status text NOT NULL DEFAULT 'received',
	error_summary text,
	received_at timestamptz NOT NULL DEFAULT now(),
	processed_at timestamptz
);

CREATE TABLE IF NOT EXISTS jp_sessions (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	token_hash text NOT NULL UNIQUE,
	role text NOT NULL CHECK (role IN ('admin', 'judge')),
	actor_label text NOT NULL,
	expires_at timestamptz NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jp_sessions_expires_at ON jp_sessions(expires_at);

CREATE TABLE IF NOT EXISTS jp_pull_requests (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	repo_full_name text NOT NULL,
	pr_number integer NOT NULL,
	pr_url text NOT NULL UNIQUE,
	title text NOT NULL DEFAULT '',
	body text NOT NULL DEFAULT '',
	author_login text NOT NULL DEFAULT '',
	head_sha text,
	head_ref text,
	head_repo_full_name text,
	head_repo_description text NOT NULL DEFAULT '',
	state text NOT NULL DEFAULT 'open',
	merged boolean NOT NULL DEFAULT false,
	team_id uuid REFERENCES jp_teams(id) ON DELETE SET NULL,
	detected_team_name text NOT NULL DEFAULT '',
	team_match_source text NOT NULL DEFAULT 'unmatched',
	issue_key text,
	created_at_gh timestamptz,
	synced_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (repo_full_name, pr_number)
);

CREATE INDEX IF NOT EXISTS idx_jp_pull_requests_repo ON jp_pull_requests(repo_full_name);
CREATE INDEX IF NOT EXISTS idx_jp_pull_requests_team ON jp_pull_requests(team_id);

