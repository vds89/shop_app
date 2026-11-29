-- 002_destinations: destination rows (all NOT approved by default; approval is an explicit admin action).
INSERT INTO destinations (country, name, approved, updated_at) VALUES
  ('IT', 'Italia', 0, 0),
  ('FR', 'Francia', 0, 0),
  ('DE', 'Germania', 0, 0),
  ('ES', 'Spagna', 0, 0),
  ('AT', 'Austria', 0, 0)
ON CONFLICT (country) DO NOTHING;
