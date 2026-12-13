import 'package:flutter_test/flutter_test.dart';
import 'package:stopmnt_app/core/services/seuils.dart';

void main() {
  const s = Seuils();
  String? t(num a, num b) => s.evaluer('tensiometre', {'systolique': a, 'diastolique': b})?.niveau;
  String? g(num x) => s.evaluer('glucometre', {'glycemie': x})?.niveau;

  test('tension : mêmes limites que le serveur, une des deux valeurs suffit', () {
    expect([t(159, 99), t(160, 95), t(179, 99), t(180, 95), t(150, 100), t(150, 110)],
        [null, 'alerte', 'alerte', 'critique', 'alerte', 'critique']);
  });
  test('glycémie : mêmes limites que le serveur', () {
    expect([g(.70), g(.71), g(.80), g(.81), g(1.79), g(1.80), g(1.99), g(2.0)],
        ['critique', 'alerte', 'alerte', null, null, 'alerte', 'alerte', 'critique']);
  });
  test('seuils propres au patient, et réponse incomplète du serveur', () {
    final p = Seuils.fromJson({'systolique': {'alerte_haut': 140, 'critique_haut': 160}, 'glycemie': null});
    expect(p.evaluer('tensiometre', {'systolique': 150, 'diastolique': 80})?.niveau, 'alerte');
    expect(p.evaluer('glucometre', {'glycemie': 2.3})?.niveau, 'critique');
  });
  test('message lisible, et appareil sans seuil', () {
    expect(s.evaluer('tensiometre', {'systolique': 192.0, 'diastolique': 121.0})?.message, 'Tension 192/121 mmHg, valeur critique');
    expect(s.evaluer('glucometre', {'glycemie': 1.85})?.message, 'Glycémie 1,85 g/L, à surveiller');
    expect(s.evaluer('pese_personne', {'poids': 70}), null);
  });
}
