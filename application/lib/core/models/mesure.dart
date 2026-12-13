// lib/core/models/mesure.dart

import 'dart:convert';

class Mesure {
  final int    id;
  final String capteur;
  final DateTime timestamp;
  final Map<String, dynamic> mesures;
  final bool anomalie;
  final bool deferred;

  const Mesure({
    required this.id,
    required this.capteur,
    required this.timestamp,
    required this.mesures,
    required this.anomalie,
    required this.deferred,
  });

  factory Mesure.fromJson(Map<String, dynamic> json) => Mesure(
    id        : json['id']        as int,
    capteur   : json['capteur']   as String,
    timestamp : DateTime.parse(json['timestamp'] as String),
    mesures   : json['mesures'] is String
        ? (jsonDecode(json['mesures'] as String) as Map<String, dynamic>? ?? {})
        : (json['mesures'] as Map<String, dynamic>? ?? {}),
    anomalie  : json['anomalie']  as bool? ?? false,
    deferred  : json['deferred']  as bool? ?? false,
  );

  // Nom, unité et nombre de décimales de chaque grandeur, tels que le patient les lit.
  static const _libelles = <String, (String, String, int)>{
    'glycemie'            : ('Glycémie', 'g/L', 2),
    'spo2'                : ('Oxygène', '%', 0),
    'fc'                  : ('Pouls', 'bpm', 0),
    'frequence_cardiaque' : ('Pouls', 'bpm', 0),
    'freq_cardiaque'      : ('Pouls', 'bpm', 0),
    'fc_repos'            : ('Pouls au repos', 'bpm', 0),
    'vfc'                 : ('Variabilité du pouls', 'ms', 0),
    'freq_resp'           : ('Respiration', '/min', 0),
    'temperature'         : ('Température', '°C', 1),
    'poids'               : ('Poids', 'kg', 1),
    'taille'              : ('Taille', 'cm', 0),
    'imc'                 : ('IMC', '', 1),
    'graisse_corp'        : ('Masse grasse', '%', 1),
    'masse_musc'          : ('Masse musculaire', 'kg', 1),
    'eau_corp'            : ('Eau corporelle', 'kg', 1),
    'pas'                 : ('Pas', '', 0),
    'calories'            : ('Calories', 'kcal', 0),
    'calories_actives'    : ('Calories actives', 'kcal', 0),
    'calories_basales'    : ('Calories au repos', 'kcal', 0),
    'distance'            : ('Distance', 'km', 2),
    'etages'              : ('Étages', '', 0),
    'eau'                 : ('Eau bue', 'L', 2),
    'sommeil'             : ('Sommeil', 'h', 1),
    'sommeil_profond'     : ('Sommeil profond', 'h', 1),
    'sommeil_rem'         : ('Sommeil paradoxal', 'h', 1),
    'sommeil_leger'       : ('Sommeil léger', 'h', 1),
  };

  static String _nombre(num v, int decimales) =>
      v.toStringAsFixed(decimales).replaceAll('.', ',');

  // Résumé lisible des valeurs mesurées : « 128/82 mmHg, Pouls 78 bpm »
  String get resume {
    final parts = <String>[];
    final sys = mesures['systolique'], dia = mesures['diastolique'];
    final tension = sys is num && dia is num;
    if (tension) parts.add('${_nombre(sys, 0)}/${_nombre(dia, 0)} mmHg');
    for (final e in mesures.entries) {
      if (tension && (e.key == 'systolique' || e.key == 'diastolique')) continue;
      final v = e.value;
      if (v == null) continue;
      final l = _libelles[e.key];
      final nom = l?.$1 ?? (e.key[0].toUpperCase() + e.key.substring(1).replaceAll('_', ' '));
      var texte = v is num ? _nombre(v, l?.$3 ?? (v is int ? 0 : 1)) : '$v';
      var unite = l?.$2 ?? '';
      if (e.key == 'distance' && v is num && v < 1) {
        texte = _nombre(v * 1000, 0);
        unite = 'm';
      }
      if (e.key == 'taille' && v is num && v < 3) {   // Health Connect donne des mètres
        texte = _nombre(v * 100, 0);
      }
      parts.add([nom, texte, if (unite.isNotEmpty) unite].join(' '));
    }
    return parts.join(', ');
  }
}
