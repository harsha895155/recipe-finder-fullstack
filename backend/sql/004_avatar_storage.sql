-- Private bounded image bytes, one row per owner. No hosted bucket or disk.
CREATE TABLE IF NOT EXISTS recipe_finder.avatar_bytes (
  user_id uuid PRIMARY KEY REFERENCES recipe_finder.users(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('image/png', 'image/jpeg', 'image/webp')),
  contents bytea NOT NULL CHECK (octet_length(contents) BETWEEN 1 AND 524288)
);
ALTER TABLE recipe_finder.avatar_bytes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON recipe_finder.avatar_bytes FROM PUBLIC;
