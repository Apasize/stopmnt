import 'package:flutter_test/flutter_test.dart';
import 'package:stopmnt_app/core/services/textes.dart';

void main() {
  test('aucun conseil de soin, seulement le renvoi au médecin', () {
    expect(Textes.conseil(critique: true), 'Contactez votre médecin sans attendre.');
    expect(Textes.conseil(critique: false), 'Contactez votre médecin.');
  });
  test('pas de sigle pour le patient, virgule décimale', () {
    expect(Textes.message('HTA critique : 185/112 mmHg'), 'Tension critique : 185/112 mmHg');
    expect(Textes.message('HTA : 165/95 mmHg'), 'Tension élevée : 165/95 mmHg');
    expect(Textes.message('Glycémie critique : 2.3 g/L'), 'Glycémie critique : 2,3 g/L');
  });
}
