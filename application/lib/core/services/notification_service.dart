// lib/core/services/notification_service.dart
// Notifications push (FCM) + notifications locales (flutter_local_notifications)
// Gère les 3 états : app ouverte, en arrière-plan, fermée

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;
import 'api_service.dart';
import 'seuils.dart';

// Handler background — doit être une fonction top-level (pas dans une classe)
// FCM appelle cette fonction dans un isolate séparé quand l'app est en arrière-plan
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  // Les messages avec champ "notification" sont affichés automatiquement par FCM.
  // Rien à faire ici sauf pour les messages data-only (sans notification).
}

class NotificationService {
  static final _messaging          = FirebaseMessaging.instance;
  static final _localNotifications = FlutterLocalNotificationsPlugin();

  static String? _pendingRoute;
  static String? _fcmToken;

  // Injecté par main.dart
  static void Function(String route)? onNavigate;
  // Appelé à la réception d'un message FCM foreground pour rafraîchir la liste
  static VoidCallback? onNouvelleAlerte;

  /// Bannière dans l'application ouverte, seulement si les notifications sont refusées.
  static void Function(AlerteLocale alerte)? onBanniere;

  /// Une alerte critique non vue est rappelée 3 fois, toutes les 10 minutes,
  /// puis on s'arrête : au-delà, c'est le médecin qui a l'alerte en charge.
  static const intervalleRelance = Duration(minutes: 10);
  static const nombreRelances    = 3;
  static const _idRelance        = 900000;

  // Alertes déjà annoncées par le téléphone : le serveur renvoie la même un peu
  // plus tard, elle ne doit pas être annoncée une seconde fois.
  static final List<(bool critique, DateTime quand)> _annoncees = [];

  static bool get _auPremierPlan =>
      WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;

  static const _channelId          = 'stopmnt_alertes';
  static const _channelNom         = 'Alertes médicales STOP-MNT';
  static const _channelDescription = 'Alertes sur vos données de santé';

  static Future<void> init() async {
    tzdata.initializeTimeZones();
    ApiService.onAlerteLocale = afficherAlerteLocale;
    ApiService.onAlerteEnregistree = () => onNouvelleAlerte?.call();
    // Enregistrer le handler background
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    // Tout ce qui touche FCM/Play Services est dans un try/catch global —
    // un appareil sans Play Services ne doit pas empêcher le démarrage de l'app.
    try {
      // Demander la permission de notifier (Android 13+ / iOS)
      await _messaging.requestPermission(
        alert      : true,
        badge      : true,
        sound      : true,
        provisional: false,
      );

      // Message reçu quand l'app est au premier plan → afficher une notif locale
      FirebaseMessaging.onMessage.listen(_afficherDepuisMessage);

      // L'utilisateur a tapé la notif FCM depuis l'arrière-plan
      FirebaseMessaging.onMessageOpenedApp.listen((_) {
        onNavigate?.call('/alertes');
      });

      // L'utilisateur a tapé la notif FCM depuis l'app fermée
      final initial = await _messaging.getInitialMessage();
      if (initial != null) _pendingRoute = '/alertes';

      // getToken() lève SERVICE_NOT_AVAILABLE sur appareil sans Play Services
      try {
        _fcmToken = await _messaging.getToken();
      } catch (_) {}

      // Mettre à jour si Firebase régénère le token
      _messaging.onTokenRefresh.listen((t) { _fcmToken = t; });
    } catch (_) {}

    // Créer le canal de notification Android 8+ (local_notifications — pas FCM)
    await _localNotifications
        .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>()
        ?.createNotificationChannel(
          const AndroidNotificationChannel(
            _channelId,
            _channelNom,
            description : _channelDescription,
            importance  : Importance.high,
          ),
        );

    // Initialiser flutter_local_notifications
    await _localNotifications.initialize(
      const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
      ),
      onDidReceiveNotificationResponse: (details) {
        annulerRelances();
        onNavigate?.call('/alertes');
      },
    );
  }

  /// À appeler après un login ou verifierSession() réussi.
  static Future<void> enregistrerToken() async {
    if (_fcmToken != null) await ApiService.enregistrerTokenFcm(_fcmToken!);
  }

  // Appeler après que le router est prêt (dans le premier postFrameCallback)
  static void processPendingRoute() {
    if (_pendingRoute != null) {
      final route = _pendingRoute!;
      _pendingRoute = null;
      onNavigate?.call(route);
    }
  }

  // Afficher depuis un message FCM reçu en foreground
  static Future<void> _afficherDepuisMessage(RemoteMessage message) async {
    // Le médecin a réglé les seuils de ce patient : l'application les relit en HTTPS.
    if (message.data['type'] == 'seuils') ApiService.actualiserSeuils();
    final notif = message.notification;
    if (notif == null) return;
    final critique = message.data['niveau'] == 'critique';
    if (message.data['type'] == 'prise_en_charge') {
      annulerRelances();   // un médecin a vu l'alerte
    } else {
      // Le message ne dit pas le niveau (rien de médical ne passe par Google) :
      // l'alerte est notée annoncée aux deux niveaux, la liste se recharge sans bannière en plus.
      _annoncees..add((true, DateTime.now()))..add((false, DateTime.now()));
    }
    await _afficher(
      id      : message.hashCode,
      titre   : notif.title ?? 'STOP-MNT',
      corps   : notif.body  ?? '',
      critique: critique,
    );
    onNouvelleAlerte?.call();
  }

  /// Alerte calculée par le téléphone lui-même, avant tout envoi (voir seuils.dart).
  /// Rend false si le patient a refusé les notifications : le serveur enverra alors la sienne.
  static Future<bool> afficherAlerteLocale(AlerteLocale alerte) async {
    final android = _localNotifications.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    final autorise = await android?.areNotificationsEnabled() != false;
    _annoncees
      ..removeWhere((a) => DateTime.now().difference(a.$2) > const Duration(hours: 1))
      ..add((alerte.critique, DateTime.now()));
    if (alerte.critique && autorise) await programmerRelances(alerte.message);
    // Une seule annonce : la notification. La bannière ne sert que si elle est refusée.
    if (!autorise) {
      if (_auPremierPlan && onBanniere != null) {
        onBanniere!(alerte);
        return true;
      }
      return false;
    }
    await _afficher(
      id      : DateTime.now().millisecondsSinceEpoch.remainder(1 << 31),
      titre   : alerte.critique ? 'Alerte critique STOP-MNT' : 'Alerte STOP-MNT',
      corps   : alerte.message,
      critique: alerte.critique,
    );
    return true;
  }

  /// Vrai si le téléphone a déjà annoncé cette alerte (même niveau, moins de 15 min d'écart).
  static bool dejaAnnoncee(bool critique, DateTime quand) => _annoncees.any((a) =>
      a.$1 == critique && a.$2.difference(quand.toLocal()).abs() < const Duration(minutes: 15));

  static Future<void> programmerRelances(String message) async {
    await annulerRelances();
    final maintenant = tz.TZDateTime.now(tz.UTC);
    for (var k = 1; k <= nombreRelances; k++) {
      try {
        await _localNotifications.zonedSchedule(
          _idRelance + k,
          'Rappel : alerte critique STOP-MNT',
          '$message. Ouvrez l\'application pour la voir.',
          maintenant.add(intervalleRelance * k),
          _details(critique: true),
          androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
          uiLocalNotificationDateInterpretation: UILocalNotificationDateInterpretation.absoluteTime,
        );
      } catch (_) {}
    }
  }

  /// Le patient a vu l'alerte, ou un médecin l'a prise en charge.
  static Future<void> annulerRelances() async {
    for (var k = 1; k <= nombreRelances; k++) {
      try { await _localNotifications.cancel(_idRelance + k); } catch (_) {}
    }
  }

  static NotificationDetails _details({required bool critique}) => NotificationDetails(
    android: AndroidNotificationDetails(
      _channelId,
      _channelNom,
      channelDescription : _channelDescription,
      importance         : Importance.high,
      priority           : Priority.high,
      icon               : '@mipmap/ic_launcher',
      color              : critique ? const Color(0xFFEF4444) : const Color(0xFFF59E0B),
    ),
  );

  static Future<void> _afficher({
    required int    id,
    required String titre,
    required String corps,
    required bool   critique,
  }) async {
    await _localNotifications.show(id, titre, corps, _details(critique: critique));
  }
}
