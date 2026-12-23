-- Each person's data key, wrapped by their password and by their recovery code. Useless without one of them.
CREATE TABLE vaults (user_id TEXT PRIMARY KEY, data JSONB NOT NULL, rev INTEGER NOT NULL);
