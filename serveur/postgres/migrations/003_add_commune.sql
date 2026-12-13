-- Commune de résidence du patient (Atlantique), pour la carte du soignant
-- et le rapprochement avec le maillage du dimensionnement réseau.
ALTER TABLE patients ADD COLUMN IF NOT EXISTS commune VARCHAR(40);
CREATE INDEX IF NOT EXISTS idx_patients_commune ON patients (commune);
