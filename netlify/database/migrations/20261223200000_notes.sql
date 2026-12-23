CREATE SEQUENCE note_seq;
CREATE TABLE notes (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data JSONB,               -- null once deleted, so other devices hear about it
  x BIGINT NOT NULL,        -- when the writer changed it; newest wins
  seq BIGINT NOT NULL,      -- order the server saw it; devices ask for "since"
  PRIMARY KEY (user_id, id)
);
CREATE INDEX notes_by_seq ON notes (user_id, seq);
CREATE TABLE looks (user_id TEXT PRIMARY KEY, data JSONB NOT NULL, x BIGINT NOT NULL);
CREATE TABLE pics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  size BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX pics_by_user ON pics (user_id);
