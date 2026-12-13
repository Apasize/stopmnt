import 'dart:async';
import 'package:flutter/foundation.dart';
import '../services/api_service.dart';

class ConnectiviteProvider extends ChangeNotifier {
  bool _joignable   = true;
  int  _nbEnAttente = 0;

  bool get joignable   => _joignable;
  int  get nbEnAttente => _nbEnAttente;

  // Appelé au retour du réseau (après la file de mesures) — ex. profil médical
  VoidCallback? onReconnexion;

  ConnectiviteProvider() {
    _nbEnAttente = ApiService.nbEnAttente;
    ApiService.onQueueChange = (n) {
      if (_nbEnAttente == n) return;
      _nbEnAttente = n;
      notifyListeners();
    };
  }

  // Pendant une coupure, on interroge le serveur toutes les 10 s : la file
  // repart dès son retour, sans attendre une action du patient.
  static const _periodeSondage = Duration(seconds: 10);
  Timer? _sondage;

  void mettreAJour(bool joignable) {
    if (_joignable == joignable) return;
    _joignable = joignable;
    notifyListeners();
    if (joignable) {
      _sondage?.cancel();
      _sondage = null;
      ApiService.viderQueue();
      onReconnexion?.call();
    } else {
      _sondage ??= Timer.periodic(_periodeSondage, (_) => ApiService.sonder());
    }
  }

  @override
  void dispose() {
    _sondage?.cancel();
    super.dispose();
  }
}
