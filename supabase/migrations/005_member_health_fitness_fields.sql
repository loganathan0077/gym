-- 005_member_health_fitness_fields.sql
-- Add health, fitness, and sensitive personal fields to existing members table
-- Reuses existing dob, blood_group, address, emergency_contact, joining_date, notes columns

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS aadhaar_number TEXT,
  ADD COLUMN IF NOT EXISTS current_weight NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS height NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS target_weight NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS medical_conditions TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS medical_notes TEXT,
  ADD COLUMN IF NOT EXISTS allergies TEXT,
  ADD COLUMN IF NOT EXISTS health_consent BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS fitness_goals TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS fitness_experience TEXT CHECK (fitness_experience IN ('beginner', 'intermediate', 'advanced')),
  ADD COLUMN IF NOT EXISTS preferred_workout_time TEXT CHECK (preferred_workout_time IN ('morning', 'afternoon', 'evening', 'flexible')),
  ADD COLUMN IF NOT EXISTS fitness_expectations TEXT;
