-- Run with the database schema owner before releasing the Day 31 API.
-- Both additions work with the Day 30 API and leave rows and grants intact.
ALTER TABLE recipe_finder.recipes
  ADD COLUMN IF NOT EXISTS planned_date date,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low','normal','high'));
