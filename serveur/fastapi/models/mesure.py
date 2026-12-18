"""
models/mesure.py
Modèles pour les mesures discrètes.
"""

import math
import re
from pydantic import BaseModel, Field, field_validator, model_validator
from typing import Literal, Optional
from datetime import datetime


# Valeurs physiquement possibles, très larges : on écarte l'impossible (erreur de saisie,
# capteur défaillant), pas l'anormal, que traitent les seuils d'alerte.
# La même table vit dans l'application (lib/core/bornes_mesures.dart) : les garder identiques.
BORNES = {
    "systolique":          (50, 300, "mmHg", "tension systolique"),
    "diastolique":         (20, 200, "mmHg", "tension diastolique"),
    "frequence_cardiaque": (20, 250, "bpm", "pouls"),
    "fc":                  (20, 250, "bpm", "pouls"),
    "fc_repos":            (20, 200, "bpm", "pouls au repos"),
    "spo2":                (50, 100, "%", "oxygène du sang"),
    "glycemie":            (0.1, 6, "g/L", "glycémie"),  # plage d'un lecteur, 10 à 600 mg/dL
    "temperature":         (30, 45, "°C", "température"),
    "poids":               (1, 350, "kg", "poids"),
    "taille":              (40, 250, "cm", "taille"),
    "imc":                 (8, 100, "kg/m²", "IMC"),
    "graisse_corp":        (2, 75, "%", "masse grasse"),
    "masse_musc":          (5, 150, "kg", "masse musculaire"),
    "eau_corp":            (5, 150, "kg", "eau corporelle"),
    "freq_resp":           (4, 80, "/min", "respiration"),
    "vfc":                 (1, 300, "ms", "variabilité du pouls"),
    "pas":                 (0, 100000, "pas", "pas"),
    "calories":            (0, 20000, "kcal", "calories"),
    "calories_actives":    (0, 10000, "kcal", "calories actives"),
    "calories_basales":    (0, 6000, "kcal", "calories au repos"),
    "distance":            (0, 150, "km", "distance"),
    "etages":              (0, 500, "étages", "étages"),
    "eau":                 (0, 15, "L", "eau bue"),
    "sommeil":             (0, 24, "h", "sommeil"),
    "sommeil_profond":     (0, 24, "h", "sommeil profond"),
    "sommeil_rem":         (0, 24, "h", "sommeil paradoxal"),
    "sommeil_leger":       (0, 24, "h", "sommeil léger"),
}


def valeurs_impossibles(mesures: dict) -> list:
    """Messages pour chaque valeur hors des bornes, non numérique ou non finie."""
    refus = []
    for k, v in mesures.items():
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            refus.append(f"{k} : valeur non numérique")
            continue
        if k in BORNES:
            lo, hi, unite, nom = BORNES[k]
            if not lo <= v <= hi:
                refus.append(f"{nom} {v:g} {unite} impossible (attendu entre {lo:g} et {hi:g} {unite})")
        elif v < 0:
            refus.append(f"{k} : valeur négative")
    return refus


class MesureCreate(BaseModel):
    """
    Données envoyées par le smartphone lors d'une mesure discrète.
    Le timestamp_data est l'heure réelle de la mesure côté patient
    (peut être dans le passé si la donnée était bufférisée).
    """
    capteur         : str
    timestamp_data  : datetime
    mesures         : dict
    deferred        : bool = False  # True si la donnée était dans le buffer local

    mesure_id       : Optional[str] = None  # identifiant stable généré par le terminal
    seq             : Optional[int] = Field(default=None, ge=0, le=65535)  # numéro de séquence du pont (16 bits)

    alerte_locale   : Optional[Literal["alerte", "critique"]] = None  # niveau déjà affiché par l'application au patient

    @field_validator("capteur")
    @classmethod
    def capteur_valide(cls, v):
        # Le nom peut venir de l'appareil (montre BLE) : on contrôle sa forme, pas une liste fermée.
        if not re.fullmatch(r"[\w .:()-]{1,50}", v):
            raise ValueError("Nom de capteur invalide")
        return v

    @model_validator(mode="after")
    def valeurs_possibles(self):
        refus = valeurs_impossibles(self.mesures)
        if refus:
            raise ValueError("Valeur impossible, mesure refusée : " + " ; ".join(refus))
        return self

    @model_validator(mode="after")
    def tension_coherente(self):
        # Une systolique inferieure ou egale a la diastolique est une erreur de saisie.
        sys_v, dia_v = self.mesures.get("systolique"), self.mesures.get("diastolique")
        if isinstance(sys_v, (int, float)) and isinstance(dia_v, (int, float)) and sys_v <= dia_v:
            raise ValueError("Tension incoherente : systolique inferieure ou egale a la diastolique")
        return self


class MesureResponse(BaseModel):
    """Réponse après enregistrement d'une mesure."""
    id          : int
    capteur     : str
    timestamp   : str
    mesures     : dict
    anomalie    : bool
    deferred    : bool
