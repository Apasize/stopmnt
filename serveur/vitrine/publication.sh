#!/bin/sh
# Nginx n'écoute le port 443 que sur 127.0.0.1 ; Tailscale tient le 443 de son adresse et lui transmet tout.
# Les deux ne se disputent donc plus le port : Nginx peut redémarrer à tout moment, dans n'importe quel ordre.
# La publication sert aussi l'application et la plateforme par l'adresse Tailscale : ne pas la couper sans
# la remplacer par « tailscale serve --bg --tcp 443 tcp://127.0.0.1:443 » (même service, sans l'accès public).
tailscale funnel --tcp=443 off >/dev/null 2>&1
tailscale funnel --https=443 off >/dev/null 2>&1

en_marche() { [ "$(docker inspect -f '{{.State.Running}}' stopmnt-nginx 2>/dev/null)" = "true" ]; }
for i in $(seq 60); do
  en_marche || docker start stopmnt-nginx >/dev/null 2>&1
  sleep 2
  en_marche && break
  sleep 3
done
if ! en_marche; then
  echo "Nginx ne démarre pas : vitrine non publiée" >&2
  exit 1
fi
# Transmission TCP brute vers Nginx : Nginx choisit le certificat selon le nom demandé
# (nom public : vitrine et certificat Let's Encrypt ; adresse IP : application et
# plateforme avec le certificat STOP-MNT).
exec tailscale funnel --bg --tcp 443 tcp://127.0.0.1:443
