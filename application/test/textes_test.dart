import 'package:flutter_test/flutter_test.dart';
import 'package:stopmnt_app/core/services/textes.dart';

void main() {
  test('une glycémie basse ne reçoit jamais le conseil d\'une glycémie élevée', () {
    for (final m in ['Glycémie critique : 0.65 g/L', 'Glycémie critique : 0,65 g/L']) {
      final c = Textes.conseil(m, critique: true);
      expect(c, contains('trop basse'));
      expect(c, contains('Prenez tout de suite du sucre'));
      expect(c, isNot(contains('élevée')));
    }
    expect(Textes.conseil('Glycémie anormale : 0.75 g/L', critique: false), contains('un peu basse'));
    expect(Textes.conseil('Glycémie critique : 2.3 g/L', critique: true), contains('très élevée'));
  });
  test('pas de sigle pour le patient, virgule décimale', () {
    expect(Textes.message('HTA critique : 185/112 mmHg'), 'Tension critique : 185/112 mmHg');
    expect(Textes.message('HTA : 165/95 mmHg'), 'Tension élevée : 165/95 mmHg');
    expect(Textes.message('Glycémie critique : 2.3 g/L'), 'Glycémie critique : 2,3 g/L');
  });
}
