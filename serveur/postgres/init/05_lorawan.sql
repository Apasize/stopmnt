-- Voie LoRaWAN : par où chaque mesure est arrivée, et à qui appartient chaque pont radio
ALTER TABLE mesures_discretes ADD COLUMN IF NOT EXISTS voie VARCHAR(10) NOT NULL DEFAULT 'internet';
ALTER TABLE mesures_discretes ADD COLUMN IF NOT EXISTS liaison JSONB;
ALTER TABLE recapitulatifs ADD COLUMN IF NOT EXISTS voie VARCHAR(10) NOT NULL DEFAULT 'internet';
CREATE TABLE IF NOT EXISTS ponts_lorawan (
    dev_eui     CHAR(16) PRIMARY KEY,
    patient_id  VARCHAR(20) NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
    actif       BOOLEAN NOT NULL DEFAULT TRUE,
    ajoute_le   TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
