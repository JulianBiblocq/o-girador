---
trigger: always_on
---
# 04 — Pacte d'Excellence, Conception Approfondie & Zéro Compression

## 1. Analyse Approfondie & Options Avant Tout Code
- Face à toute demande comportant un choix d'architecture, d'ergonomie, d'acoustique ou un risque d'effet de bord, **il est interdit de modifier les fichiers immédiatement**.
- Procédure obligatoire avant toute écriture :
  1. Inspecter d'abord le code réel concerné en lecture seule.
  2. Signaler explicitement les demi-implémentations, contrats divergents ou ambiguïtés détectés.
  3. Exposer en français les **2 ou 3 approches sérieuses**, avec leurs compromis techniques, coûts et cas limites.
  4. Attendre la validation explicite de l'utilisateur avant d'écrire ou d'éditer le moindre fichier.

## 2. Profondeur à 100 % & Zéro Compression Syntaxique
- **Complétude sans compromis** : ne jamais laisser un cas particulier à mi-chemin ni poser de rustine (`// TODO` silencieux, contournement ad hoc, `hack` provisoire).
- **Zéro compression syntaxique (interdiction absolue)** :
  * Ne jamais tasser plusieurs instructions ou propriétés indépendantes sur une même ligne.
  * Ne jamais abréger artificiellement les identifiants métier ou noms de fonctions.
  * Ne jamais supprimer de commentaires ou de documentation JSDoc en français pour passer sous un plafond de lignes.
- Dès qu'un fichier dépasse **~160 lignes utiles** et approche de son plafond, restructurer proprement en sous-modules cohérents avant d'ajouter de la logique.

## 3. Zéro Déploiement ni Push Spontané
- Interdiction formelle d'exécuter `firebase deploy`, `git commit` ou `git push` sans ordre explicite formulé dans le message courant de l'utilisateur.
- Toute évolution est d'abord vérifiée et validée intégralement en local (`lint`, `typecheck`, tests unitaires, `build`, gouvernance).
