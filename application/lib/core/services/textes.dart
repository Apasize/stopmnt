// lib/core/services/textes.dart
// Ce que lit le patient : pas de sigle médical, pas de conseil de soin.

class Textes {
  /// « HTA critique : 185/112 mmHg » (serveur) devient « Tension critique : 185/112 mmHg ».
  static String message(String m) => m
      .replaceFirst(RegExp(r'^HTA critique'), 'Tension critique')
      .replaceFirst(RegExp(r'^HTA'), 'Tension élevée')
      .replaceAllMapped(RegExp(r'(\d)\.(\d)'), (x) => '${x[1]},${x[2]}');

  static const _capteurs = {
    'tensiometre': 'Tensiomètre', 'glucometre': 'Glucomètre', 'oxymetre': 'Oxymètre', 'thermometre': 'Thermomètre',
    'pese_personne': 'Pèse-personne', 'balance': 'Balance', 'montre': 'Montre', 'activite': 'Activité', 'taille': 'Taille',
  };
  static String capteur(String c) => _capteurs[c] ?? c;
  static String niveau(String n) => n == 'critique' ? 'Critique' : 'À surveiller';

  /// L'application ne donne pas de conseil médical : elle renvoie au médecin.
  static String conseil({required bool critique}) =>
      critique ? 'Contactez votre médecin sans attendre.' : 'Contactez votre médecin.';
}
