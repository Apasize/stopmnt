// lib/core/models/alerte.dart
class Alerte {
  final int      id;
  final String?  patientId;
  final String?  departement;
  final String   capteur;
  final String   niveau;
  final String   message;
  final DateTime timestamp;
  final bool     acquittee;
  final DateTime? vueLe;   // un soignant a pris l'alerte en charge

  const Alerte({
    required this.id,
    this.patientId,
    this.departement,
    required this.capteur,
    required this.niveau,
    required this.message,
    required this.timestamp,
    required this.acquittee,
    this.vueLe,
  });

  factory Alerte.fromJson(Map<String, dynamic> json) => Alerte(
    id          : json['id']                       as int,
    patientId   : json['patient_id']               as String?,
    departement : json['departement']              as String?,
    capteur     : json['capteur']                  as String,
    niveau      : json['niveau']                   as String,
    message     : json['message']                  as String,
    timestamp   : DateTime.parse(json['timestamp'] as String),
    // acquittee peut être absent dans /mes-alertes
    acquittee   : json['acquittee']                as bool? ?? false,
    vueLe       : json['vue_le'] is String ? DateTime.parse(json['vue_le'] as String) : null,
  );

  bool get estCritique => niveau == 'critique';
}