-- Schema for Site Pending Works (Neon PostgreSQL)
-- Note: No item serial number column is included per project specification.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  discipline VARCHAR(100) NOT NULL,
  location VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  last_updated_by INT REFERENCES users(id),
  last_action VARCHAR(100),
  last_comment TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_photos (
  id SERIAL PRIMARY KEY,
  task_id INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  uploaded_by INT NOT NULL REFERENCES users(id),
  image_url TEXT NOT NULL,
  comment TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_by INT REFERENCES users(id),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS task_updates (
  id SERIAL PRIMARY KEY,
  task_id INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id),
  action_type VARCHAR(30) NOT NULL
    CHECK (action_type IN ('status_change', 'photo_upload', 'photo_delete')),
  status VARCHAR(20),
  comment TEXT,
  photo_id INT REFERENCES task_photos(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure existing databases receive audit & comment columns
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_updated_by INT REFERENCES users(id);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_action VARCHAR(100);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_comment TEXT;

ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS comment TEXT;
ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS deleted_by INT REFERENCES users(id);
ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Seed all 57 checklist items (only if tasks table is empty)
INSERT INTO tasks (discipline, location, description)
SELECT * FROM (VALUES
  -- Plumbing (8)
  ('Plumbing', 'Terrace', 'Water tank inlet and outlet connections'),
  ('Plumbing', 'Terrace', 'Pressure pump installation'),
  ('Plumbing', 'Terrace', 'Geyser installation'),
  ('Plumbing', 'SF powder room', 'Plumbing connections and basin fixing'),
  ('Plumbing', 'Second floor', 'RWDP trap'),
  ('Plumbing', 'GF parents'' room', 'Vanity plumbing'),
  ('Plumbing', 'Master bathroom', 'Vanity sink installation'),
  ('Plumbing', 'Master bathroom', 'Sanitary fixtures installation'),

  -- Electrical (10)
  ('Electrical', 'Second floor', 'Pending electrical points and downlights'),
  ('Electrical', 'Second floor', 'Speaker wiring'),
  ('Electrical', 'Passage', 'Spotlights'),
  ('Electrical', 'Recreation / guest room', 'Lights'),
  ('Electrical', 'FBR portico', 'Lighting'),
  ('Electrical', 'GF parents'' room', 'Lighting'),
  ('Electrical', 'Kitchen', 'Lighting'),
  ('Electrical', 'Master bedroom closet', 'Lighting'),
  ('Electrical', 'Master bathroom', 'Vanity lights'),
  ('Electrical', 'Master bedroom', 'Lights'),

  -- False Ceiling (4)
  ('False Ceiling', 'Recreation / guest room', 'False ceiling completion'),
  ('False Ceiling', 'Master bedroom closet', 'False ceiling completion'),
  ('False Ceiling', 'Master bedroom', 'False ceiling completion'),
  ('False Ceiling', 'Family room', 'False ceiling completion'),

  -- Carpentry (5)
  ('Carpentry', 'Kitchen', 'Cabinet installation'),
  ('Carpentry', 'Living room', 'TV unit'),
  ('Carpentry', 'Master bedroom closet', 'Wardrobe door fixing'),
  ('Carpentry', 'SF powder room', 'Vanity unit'),
  ('Carpentry', 'GF parents'' room', 'Vanity unit'),

  -- MS Fabrication (6)
  ('MS Fabrication', 'Staircase', 'Railing installation'),
  ('MS Fabrication', 'FBR portico', 'Railing installation'),
  ('MS Fabrication', 'Second floor', 'Bar counter framework'),
  ('MS Fabrication', 'FBR portico', 'Bar counter framework'),
  ('MS Fabrication', 'Terrace', 'Shaft closure with mosquito mesh'),
  ('MS Fabrication', 'Master bathroom', 'Pending fabrication - confirm scope'),

  -- Stone Works (1)
  ('Stone Works', 'Bar counters', 'Stone countertop installation'),

  -- Tile & Flooring Works (3)
  ('Tile & Flooring Works', 'Master bathroom', 'Grouting'),
  ('Tile & Flooring Works', 'Master bedroom', 'Grouting'),
  ('Tile & Flooring Works', 'Entire house', 'Flooring polishing (all applicable surfaces)'),

  -- Painting (8)
  ('Painting', 'All internal rooms - walls and ceilings', 'Painting'),
  ('Painting', 'All bedrooms and closets', 'Painting'),
  ('Painting', 'Living, drawing and dining areas', 'Painting'),
  ('Painting', 'Kitchen', 'Painting'),
  ('Painting', 'Family room', 'Painting'),
  ('Painting', 'Recreation / guest room', 'Painting'),
  ('Painting', 'Staircase, passages and landings', 'Painting'),
  ('Painting', 'Entire house interiors', 'Surface rectification, sanding and final touch-ups'),

  -- Invisible Grills (1)
  ('Invisible Grills', 'Balcony', 'Invisible grill installation'),

  -- Landscaping (4)
  ('Landscaping', 'All landscape areas', 'Soil and planting bed preparation'),
  ('Landscaping', 'All landscape areas', 'Plant placement as per planting plan'),
  ('Landscaping', 'All landscape areas', 'Planting'),
  ('Landscaping', 'All landscape areas', 'Watering and landscape cleaning'),

  -- Miscellaneous (2)
  ('Miscellaneous', 'Dining area', 'Section work - confirm scope'),
  ('Miscellaneous', 'GF parents'' sit-out', 'Confirm pending scope'),

  -- Testing & Commissioning (3)
  ('Testing & Commissioning', 'Entire house', 'Plumbing and leakage testing'),
  ('Testing & Commissioning', 'Entire house', 'Electrical and lighting testing'),
  ('Testing & Commissioning', 'Terrace', 'Pressure pump and geyser testing'),

  -- Housekeeping (2)
  ('Housekeeping', 'Entire house', 'Construction debris removal'),
  ('Housekeeping', 'Entire house', 'Final deep cleaning')
) AS seed_data(discipline, location, description)
WHERE NOT EXISTS (SELECT 1 FROM tasks LIMIT 1);