-- The three migrations of the versions before Drizzle, as they ran in the installations that already exist.
CREATE TABLE migrations (version integer PRIMARY KEY);
INSERT INTO migrations VALUES (1), (2), (3);

CREATE TABLE settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE sessions (hash text PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE TABLE pulls (
  repo text NOT NULL, number integer NOT NULL, title text NOT NULL, author text NOT NULL, url text NOT NULL,
  PRIMARY KEY (repo, number)
);
CREATE TABLE runs (
  id uuid PRIMARY KEY, repo text NOT NULL, number integer NOT NULL, pull jsonb NOT NULL, flow jsonb NOT NULL,
  status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE INDEX runs_by_date ON runs (created_at DESC);
CREATE UNIQUE INDEX one_open_run_per_pull ON runs (repo, number) WHERE status IN ('running', 'waiting');
CREATE TABLE node_states (
  run_id uuid NOT NULL REFERENCES runs ON DELETE CASCADE, node_id text NOT NULL, status text NOT NULL,
  started_at timestamptz, finished_at timestamptz, output jsonb, error text, PRIMARY KEY (run_id, node_id)
);
CREATE TABLE logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs ON DELETE CASCADE,
  node_id text NOT NULL, at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL, text text NOT NULL
);
CREATE INDEX logs_by_node ON logs (run_id, node_id, id);
CREATE TABLE messages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs ON DELETE CASCADE,
  role text NOT NULL, engine text NOT NULL, text text NOT NULL, status text NOT NULL,
  proposals jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_by_run ON messages (run_id, id);

ALTER TABLE messages DROP COLUMN proposals, ADD COLUMN changes jsonb NOT NULL DEFAULT '[]';

ALTER TABLE runs ADD COLUMN follow jsonb;
CREATE TABLE follows (
  repo text NOT NULL, number integer NOT NULL, run_id uuid NOT NULL REFERENCES runs ON DELETE CASCADE, state jsonb NOT NULL,
  PRIMARY KEY (repo, number)
);
INSERT INTO follows SELECT DISTINCT ON (r.repo, r.number) r.repo, r.number, r.id, jsonb_build_object(
    'reviewedSha', r.pull->>'headSha', 'seenSha', r.pull->>'headSha', 'seenAt', floor(extract(epoch FROM r.created_at) * 1000),
    'open', '[]'::jsonb, 'resolvedSeen', '[]'::jsonb, 'closed', '[]'::jsonb, 'loose', '[]'::jsonb, 'count', jsonb_array_length(a.output->'decision'->'selected'))
  FROM runs r JOIN node_states a ON a.run_id = r.id AND a.node_id = 'approval'
  WHERE r.status = 'done' AND a.output->'decision'->>'event' <> 'APPROVE' ORDER BY r.repo, r.number, r.created_at DESC;
