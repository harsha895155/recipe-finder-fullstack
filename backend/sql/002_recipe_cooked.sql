-- Run with the database schema owner before releasing the Day 30 API.
-- Existing recipes default to planned; the old API can still use the table.
ALTER TABLE recipe_finder.recipes
  ADD COLUMN IF NOT EXISTS cooked boolean NOT NULL DEFAULT false;
