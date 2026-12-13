-- Seuils propres à un patient : qui les a réglés, quand ; et la règle qui a déclenché chaque alerte
ALTER TABLE alertes ADD COLUMN IF NOT EXISTS regle TEXT;
CREATE TABLE IF NOT EXISTS seuils_historique (
    id          SERIAL PRIMARY KEY,
    patient_id  VARCHAR(20) NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
    seuils      JSONB NOT NULL,           -- {} : retour aux valeurs par défaut
    regle_par   INTEGER REFERENCES utilisateurs(id) ON DELETE SET NULL,
    regle_le    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_seuils_patient ON seuils_historique (patient_id, regle_le DESC);
