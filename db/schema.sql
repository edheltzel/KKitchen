-- Fresh local database. Existing databases take migrations/ instead: 0000 is this schema
-- without meal_slots.seen, and 0001 adds that column.
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE
);

CREATE TABLE recipes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE weeks (
  monday TEXT PRIMARY KEY
);

CREATE TABLE meal_slots (
  week TEXT NOT NULL REFERENCES weeks (monday),
  day TEXT NOT NULL,
  meal TEXT NOT NULL,
  seen TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (week, day, meal)
);

CREATE TABLE slot_items (
  week TEXT NOT NULL,
  day TEXT NOT NULL,
  meal TEXT NOT NULL,
  position INTEGER NOT NULL,
  recipe_id TEXT NOT NULL REFERENCES recipes (id),
  PRIMARY KEY (week, day, meal, position),
  FOREIGN KEY (week, day, meal) REFERENCES meal_slots (week, day, meal)
);

CREATE TABLE ratings (
  recipe_id TEXT NOT NULL REFERENCES recipes (id),
  person TEXT NOT NULL REFERENCES people (id),
  value TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (recipe_id, person)
);

CREATE TABLE ticks (
  recipe_id TEXT NOT NULL REFERENCES recipes (id),
  person TEXT NOT NULL REFERENCES people (id),
  item_id TEXT NOT NULL,
  PRIMARY KEY (recipe_id, person, item_id)
);

INSERT INTO people (id, email) VALUES ('ed', 'ed@local'), ('kristina', 'kristina@local');

INSERT INTO recipes (id, name, created_at) VALUES
  ('fried-chicken', 'Fried Chicken', '2026-11-18'),
  ('slow-cooker-roast', 'Slow Cooker Roast', '2026-11-18'),
  ('high-protein-brownies', 'High-Protein Brownies', '2026-11-18');
