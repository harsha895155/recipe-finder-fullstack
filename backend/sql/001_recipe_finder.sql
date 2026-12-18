CREATE SCHEMA IF NOT EXISTS recipe_finder;
REVOKE ALL ON SCHEMA recipe_finder FROM PUBLIC;

CREATE TABLE IF NOT EXISTS recipe_finder.users (
  id uuid PRIMARY KEY,
  name varchar(100) NOT NULL CHECK (char_length(name) >= 2),
  email varchar(254) UNIQUE NOT NULL CHECK (email = lower(email)),
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin'))
);
CREATE TABLE IF NOT EXISTS recipe_finder.contributors (
  id uuid PRIMARY KEY,
  user_id uuid UNIQUE REFERENCES recipe_finder.users(id) ON DELETE SET NULL,
  name varchar(100) NOT NULL CHECK (char_length(name) >= 2),
  bio varchar(500) NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS recipe_finder.recipes (
  id varchar(80) PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title varchar(150) NOT NULL,
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 2880),
  category varchar(45) NOT NULL,
  ingredients text[] NOT NULL CHECK (cardinality(ingredients) BETWEEN 1 AND 40),
  steps text[] NOT NULL CHECK (cardinality(steps) BETWEEN 1 AND 40),
  owner_id uuid REFERENCES recipe_finder.users(id) ON DELETE SET NULL,
  contributor_id uuid NOT NULL REFERENCES recipe_finder.contributors(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recipes_owner_idx ON recipe_finder.recipes(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS recipes_contributor_idx ON recipe_finder.recipes(contributor_id);

CREATE TABLE IF NOT EXISTS recipe_finder.favorites (
  owner_id uuid NOT NULL REFERENCES recipe_finder.users(id) ON DELETE CASCADE,
  recipe_id varchar(80) NOT NULL REFERENCES recipe_finder.recipes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, recipe_id)
);
CREATE INDEX IF NOT EXISTS favorites_recipe_idx ON recipe_finder.favorites(recipe_id);
