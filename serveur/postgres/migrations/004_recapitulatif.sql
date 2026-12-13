-- Récapitulatif quotidien (mémoire, chapitre 2) : chaque mesure de routine du pont
-- porte un numéro de séquence ; le serveur renvoie au pont le dernier numéro reçu
-- et le masque des 32 précédents (6 octets), et le pont retransmet ce qui manque.
ALTER TABLE mesures_discretes ADD COLUMN IF NOT EXISTS seq INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_mesure_seq ON mesures_discretes (patient_id, seq) WHERE seq IS NOT NULL;

CREATE TABLE IF NOT EXISTS recapitulatifs (
    id           SERIAL PRIMARY KEY,
    patient_id   VARCHAR(20) REFERENCES patients(patient_id),
    horodatage   TIMESTAMPTZ DEFAULT NOW(),
    dernier_seq  INTEGER,
    masque       BIGINT,
    octets_hex   VARCHAR(12),
    manquants    INTEGER[]
);
CREATE INDEX IF NOT EXISTS idx_recap_patient ON recapitulatifs (patient_id, horodatage DESC);
