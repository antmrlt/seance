#!/bin/bash
# Lancé par l'image de qBittorrent avant le programme. Au redémarrage de la machine, Docker relance les conteneurs sans
# respecter depends_on ; or qBittorrent choisit ses adresses au départ : sans celle du VPN, il reste bloqué à 0 %.
adresse() { ip -4 addr show dev tun0 2>/dev/null | grep -q 'inet '; }

adresse || echo 'Séance : qBittorrent attend le VPN.'
until adresse; do sleep 1; done
echo 'Séance : VPN prêt.'
