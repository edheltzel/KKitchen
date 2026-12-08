-- meal_slots.seen is the list a device last read, so two saves of the same meal cannot both win.
ALTER TABLE meal_slots ADD COLUMN seen TEXT NOT NULL DEFAULT '[]';
