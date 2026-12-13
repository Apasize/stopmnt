// lib/core/services/textes.dart
// Ce que lit le patient : pas de sigle médical, et un conseil qui correspond au sens de l'anomalie.
// Conseils généraux, à valider par les soignants du projet avant tout usage réel.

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

  static double? _glycemie(String m) {
    final x = RegExp(r'Glyc[^:]*:\s*([\d.,]+)').firstMatch(m);
    return x == null ? null : double.tryParse(x[1]!.replaceAll(',', '.'));
  }

  static String conseil(String message, {required bool critique}) {
    final g = _glycemie(message);
    if (g != null) {
      if (g < 1.2) {
        return critique
            ? 'Votre glycémie est trop basse. Prenez tout de suite du sucre (jus de fruit, morceaux de sucre), '
                'puis mesurez de nouveau après 15 minutes. En cas de malaise, faites appeler les urgences.'
            : 'Votre glycémie est un peu basse. Mangez quelque chose de sucré, puis mesurez de nouveau après 15 minutes.';
      }
      return critique
          ? 'Votre glycémie est très élevée. Contactez votre médecin sans attendre, '
              'et allez aux urgences si vous vous sentez mal.'
          : 'Votre glycémie est élevée. Évitez les aliments sucrés et parlez-en à votre médecin.';
    }
    final m = message.toLowerCase();
    if (m.contains('hta') || m.contains('tension')) {
      return critique
          ? 'Votre tension est très élevée. Reposez-vous, mesurez de nouveau, et contactez votre médecin sans attendre. '
              'Allez aux urgences en cas de douleur dans la poitrine, de faiblesse ou de trouble de la parole.'
          : 'Votre tension est élevée. Reposez-vous, puis mesurez de nouveau. Parlez-en à votre médecin si cela dure.';
    }
    return 'Une de vos mesures sort des valeurs prévues. Parlez-en à votre médecin.';
  }
}
