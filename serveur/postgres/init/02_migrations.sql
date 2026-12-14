-- Base neuve : mêmes évolutions que le dossier migrations, à appliquer avant 05 et 06
-- Migration 001 : ajout du token FCM pour les notifications push
ALTER TABLE device_registry
    ADD COLUMN IF NOT EXISTS fcm_token TEXT;

CREATE INDEX IF NOT EXISTS idx_device_fcm
    ON device_registry(patient_id, fcm_token)
    WHERE actif = TRUE AND fcm_token IS NOT NULL;
ALTER TABLE mesures_discretes ADD COLUMN IF NOT EXISTS mesure_uuid VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mesure_uuid ON mesures_discretes (patient_id, mesure_uuid) WHERE mesure_uuid IS NOT NULL;
-- Commune de résidence du patient (Atlantique), pour la carte du soignant
-- et le rapprochement avec le maillage du dimensionnement réseau.
ALTER TABLE patients ADD COLUMN IF NOT EXISTS commune VARCHAR(40);
CREATE INDEX IF NOT EXISTS idx_patients_commune ON patients (commune);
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

-- Dossier médical saisi dans l'application
CREATE TABLE public.profil_medical (
    id integer NOT NULL,
    patient_id character varying(20) NOT NULL,
    groupe_sanguin character varying(5),
    antecedents jsonb DEFAULT '[]'::jsonb NOT NULL,
    maladies_chroniques jsonb DEFAULT '[]'::jsonb NOT NULL,
    traitements jsonb DEFAULT '[]'::jsonb NOT NULL,
    mis_a_jour timestamp with time zone DEFAULT now()
);
CREATE SEQUENCE public.profil_medical_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.profil_medical_id_seq OWNED BY public.profil_medical.id;
ALTER TABLE ONLY public.profil_medical ALTER COLUMN id SET DEFAULT nextval('public.profil_medical_id_seq'::regclass);
ALTER TABLE ONLY public.profil_medical
    ADD CONSTRAINT profil_medical_patient_id_key UNIQUE (patient_id);
ALTER TABLE ONLY public.profil_medical
    ADD CONSTRAINT profil_medical_pkey PRIMARY KEY (id);
CREATE INDEX idx_profil_medical_patient ON public.profil_medical USING btree (patient_id);
ALTER TABLE ONLY public.profil_medical
    ADD CONSTRAINT profil_medical_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(patient_id);
