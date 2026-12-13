import 'package:flutter_test/flutter_test.dart';
import 'package:stopmnt_app/core/models/mesure.dart';

Mesure m(Map<String, dynamic> v) => Mesure(
    id: 1, capteur: 'balance', timestamp: DateTime(2026), mesures: v, anomalie: false, deferred: false);

void main() {
  test('la tension se lit 128/82 mmHg', () {
    expect(m({'systolique': 128, 'diastolique': 82, 'frequence_cardiaque': 96}).resume,
        '128/82 mmHg, Pouls 96 bpm');
  });
  test('une distance courte se lit en mètres', () {
    expect(m({'distance': 0.1594215330025374}).resume, 'Distance 159 m');
    expect(m({'distance': 2.5}).resume, 'Distance 2,50 km');
  });
  test('la glycémie garde deux décimales et une clé inconnue reste lisible', () {
    expect(m({'glycemie': 2.3, 'autre_valeur': 4}).resume, 'Glycémie 2,30 g/L, Autre valeur 4');
  });
}
