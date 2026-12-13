// lib/core/services/seuils.dart
// Premier tri, au plus près de la source : le téléphone compare la mesure aux seuils avant tout
// envoi, donc même sans réseau. Le serveur refait toujours la comparaison et crée l'alerte du médecin.
// Les valeurs par défaut sont celles du serveur (config.py) ; celles du patient viennent de /mesures/seuils.

class AlerteLocale {
  final String niveau; // 'critique' ou 'alerte'
  final String message;
  const AlerteLocale(this.niveau, this.message);
  bool get critique => niveau == 'critique';
}

class Seuils {
  static const Map<String, Map<String, num>> defaut = {
    'systolique' : {'alerte_haut': 160, 'critique_haut': 180},
    'diastolique': {'alerte_haut': 100, 'critique_haut': 110},
    'glycemie'   : {'critique_bas': 0.70, 'alerte_bas': 0.80, 'alerte_haut': 1.80, 'critique_haut': 2.00},
  };

  final Map<String, Map<String, num>> _v;
  const Seuils([this._v = defaut]);

  /// Réponse du serveur ; une grandeur absente ou illisible garde sa valeur par défaut.
  factory Seuils.fromJson(Map<String, dynamic> json) {
    final v = Map<String, Map<String, num>>.from(defaut);
    for (final g in defaut.keys) {
      final s = json[g];
      if (s is Map) {
        v[g] = {for (final e in s.entries) if (e.value is num) '${e.key}': e.value as num};
      }
    }
    return Seuils(v);
  }

  static int rang(String? niveau) => niveau == 'critique' ? 2 : niveau == 'alerte' ? 1 : 0;

  int _rang(String grandeur, num? x) {
    final s = _v[grandeur];
    if (x == null || s == null) return 0;
    bool haut(String k) => s[k] != null && x >= s[k]!;
    bool bas(String k) => s[k] != null && x <= s[k]!;
    if (haut('critique_haut') || bas('critique_bas')) return 2;
    return haut('alerte_haut') || bas('alerte_bas') ? 1 : 0;
  }

  /// Null si la mesure est dans les seuils, ou si cet appareil n'en a pas.
  AlerteLocale? evaluer(String capteur, Map<String, dynamic> mesures) {
    num? v(String k) => mesures[k] is num ? mesures[k] as num : null;
    int rang = 0;
    String texte = '';
    if (capteur == 'tensiometre') {
      final s = v('systolique'), d = v('diastolique'); // l'une des deux suffit
      final a = _rang('systolique', s), b = _rang('diastolique', d);
      rang = a > b ? a : b;
      texte = 'Tension ${s?.round()}/${d?.round()} mmHg';
    } else if (capteur == 'glucometre') {
      final g = v('glycemie');
      rang = _rang('glycemie', g);
      texte = 'Glycémie ${g?.toStringAsFixed(2).replaceAll('.', ',')} g/L';
    }
    if (rang == 0) return null;
    return AlerteLocale(rang == 2 ? 'critique' : 'alerte', rang == 2 ? '$texte, valeur critique' : '$texte, à surveiller');
  }
}
