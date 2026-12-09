---
trigger: glob
globs: "**/src/**/*.js, **/src/**/*.jsx, **/src/**/*.ts, **/src/**/*.tsx, **/src/**/*.mjs, **/src/**/*.css"
---
# 01 — Loi des Lignes Utiles (`220` / `280`) & Mode Cliquet Anti-Monolithe (`src/`)

## 1. Décompte en Lignes de Code Utiles Uniquement
Dans l'ensemble des dépôts de l'écosystème **O Girador**, la taille d'un fichier dans `src/` est mesurée en **lignes de code utiles** (`countUsefulLines`) :
- Sont **exclus** du décompte : les lignes vides et les commentaires (`// ...`, `/* ... */`, blocs JSDoc), afin d'encourager l'aération du code et la documentation en français.
- L'analyseur lexical préserve intégralement les littéraux chaînes (`'...'`, `"..."`, `` `...` ``) et expressions régulières (ex. URLs `"https://..."` non tronquées sur `//`).

## 2. Plafonds sur Fichiers Neufs ou Sains
- **Seuil de vigilance / réflexion de découpage : `160` lignes utiles**. Dès qu'un module approche ou dépasse ~160 lignes utiles, préparer son découpage modulaire propre.
- **Standard `src/**`** (UI, composants, hooks, stores, services, types, catalog, themes, pwa, bench, utils) : **`<= 220` lignes utiles**.
- **Moteurs algorithmiques purs (`src/audio/**`, `src/music/**`, `src/dsp/**`)** : **`<= 280` lignes utiles**.
- **Clause anti-compression stricte** : il est formellement interdit de tasser plusieurs instructions sur une même ligne, d'abréger les identifiants ou de supprimer des commentaires JSDoc français pour passer sous le plafond (voir `04-excellence-and-deep-design.md`).

## 3. Exemptions de Plafond
- Les purs dictionnaires de traductions (`src/locales/**`, `src/i18n/**`) sont **exemptés** du plafond de lignes utiles.
- Ils demeurent néanmoins soumis à 100 % aux gardes lexicaux (`00-naming-and-lexicon.md` : Règle 0, interdiction de `Bateria` en Maracatu et interdiction de `IA` dans l'UI).

## 4. Mode Cliquet Strict (Ratchet) sur Monolithes Historiques (`> Plafond`)
- Lorsqu'une intervention cible un fichier legacy existant dépassant déjà son plafond (`oldUsefulLines > plafond`, ex. dans `Organizador`) :
  1. **Croissance interdite (`newUsefulLines <= oldUsefulLines`)** : `pre_write_guard.mjs` bloque toute édition qui augmente le nombre de lignes utiles du fichier.
  2. **Protocole Boy-Scout en 2 temps** :
     * **Temps 1 (Extraction à périmètre 100 % identique)** : extraire la sous-brique touchée dans un nouveau module cohérent (`< 220` lignes utiles) et faire baisser la taille du monolithe.
     * **Temps 2 (Évolution)** : appliquer la nouvelle fonctionnalité ou correction dans ce fichier neuf.
