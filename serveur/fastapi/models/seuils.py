"""
models/seuils.py
Seuils d'alerte d'un patient, réglés par son médecin. Bornes larges : elles arrêtent une faute
de frappe, elles ne remplacent pas le jugement clinique.
"""
from pydantic import BaseModel, Field, model_validator


class Haut(BaseModel):
    alerte_haut   : float
    critique_haut : float

    @model_validator(mode="after")
    def ordre(self):
        if self.alerte_haut >= self.critique_haut:
            raise ValueError("Le seuil critique doit dépasser le seuil à surveiller")
        return self


class Systolique(Haut):
    alerte_haut   : float = Field(ge=100, le=220)
    critique_haut : float = Field(ge=110, le=250)


class Diastolique(Haut):
    alerte_haut   : float = Field(ge=60, le=130)
    critique_haut : float = Field(ge=70, le=150)


class Glycemie(Haut):
    critique_bas  : float = Field(ge=0.3, le=1.0)
    alerte_bas    : float = Field(ge=0.4, le=1.2)
    alerte_haut   : float = Field(ge=1.0, le=4.0)
    critique_haut : float = Field(ge=1.2, le=6.0)

    @model_validator(mode="after")
    def ordre_bas(self):
        if not self.critique_bas < self.alerte_bas < self.alerte_haut:
            raise ValueError("Seuils de glycémie dans le désordre")
        return self


class SeuilsPatient(BaseModel):
    systolique  : Systolique
    diastolique : Diastolique
    glycemie    : Glycemie
