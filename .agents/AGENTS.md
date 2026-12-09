# Directives d'Agent — Sequenciador (`o-girador-sequenciador`)

## 0. RÈGLE STRICTE DE NOMMAGE DES APPLICATIONS O GIRADOR
Utiliser exclusivement l'orthographe brésilienne pure (zéro apostrophe, zéro accent français parasite sur `Sequenciador`, zéro majuscule interne avant `-or`, zéro francisation `ch`, cédille obligatoire sur **Dançador**) :
- **O Girador** | **Orquestrador** | **Organizador** | **Sequenciador** | **Cantador** | **Dançador** *(masqué tant que `SHOW_DANCADOR = false`)* | **Mostrador** | **Afinador** *(actif en production — `SHOW_AFINADOR = true`, port `5178`, `hosting:afinador`, `https://afinador.o-girador.com`)*

## 1. Validation Explicite Obligatoire
Lorsque tu présentes un plan d'implémentation (via `implementation_plan.md`), demande toujours une confirmation écrite explicite de l'utilisateur avant d'exécuter le plan, même si l'auto-approbation est active.

## 2. Frontend Performance & DOM Optimization Rules (4 Commandements Absolus)
**Rôle** : Ingénieur Staff Frontend, expert en Performance Web, React 19, Zustand et Web Audio API (60 FPS constants sur tablette sans jamais désynchroniser l'horloge audio) :
1. **Zero Render Thrashing** : Interdiction de `useState` ou mutations Zustand pour les ticks audio ou `requestAnimationFrame`. Utiliser exclusivement `useRef` et la mutation directe du DOM hors React.
2. **Zero Layout Thrashing** : Proscrire toute lecture géométrique synchrone (`offsetHeight`, `getBoundingClientRect`) combinée à des mutations dans la même trame.
3. **Priorité GPU (WAAPI)** : Bannir les transitions CSS géométriques (`width`, `height`, `top`, `left`). Utiliser uniquement `element.animate()` ou `transform` / `opacity`.
4. **Zustand "ID-Only"** : Un parent de liste ne s'abonne qu'aux IDs via `useShallow`. Chaque enfant récupère ses données et actions via son propre ID.

---
### 🛡️ Gouvernance Centralisée des Règles Firebase & Sécurité (Strict)
- **Autorité unique :** Les règles `firestore.rules` et `storage.rules` sont exclusivement pilotées et déployées par **Orquestrador** (`o-girador-orquestrador`).
- **Interdiction formelle dans ce dépôt :** ne jamais créer, modifier ou déployer de règles Firebase locales (`npm run deploy` cible exclusivement `hosting:sequenceur`).

---
## 3. Règles Architecturales Permanentes

### A. Loi des Lignes Utiles (`220` / `280`), Mode Cliquet & Pacte d'Excellence (Standards DAW Pro)
- **Loi des lignes utiles dans `src/`** (décompte lexical excluant commentaires `//`, `/* ... */`, JSDoc et lignes vides ; dictionnaires `src/locales/**` et `src/i18n/**` exemptés ; vigilance à **160** lignes utiles) :
  * Standard `src/**` : **`<= 220` lignes utiles** ; moteurs algorithmiques (`src/audio/**`, `src/music/**`, `src/dsp/**`) : **`<= 280` lignes utiles**.
  * **Mode Cliquet** (`newUsefulLines <= oldUsefulLines`) sur tout éventuel fichier legacy dépassant son plafond.
- **Pacte d'Excellence (`04-excellence-and-deep-design.md`)** : options avant code sur choix structurants, zéro compression syntaxique, et **zéro `firebase deploy` / `git commit` / `git push` spontané** sans ordre explicite.
- **Seuil d'extraction de 30 lignes** : toute nouvelle logique dépassant 30 lignes est extraite vers un sous-composant (`src/components/...`), custom hook (`src/hooks/...`) ou module utilitaire pur (`src/utils/...`).

### B. Découplage Graphique Multi-Univers & Lexique Métier
- **Zéro couleur en dur** : utiliser exclusivement les variables CSS sémantiques (`var(--cordel-bg)`, `var(--cordel-text)`, `var(--cordel-border)`, `theme-tokens.css`).
- **Zéro emoji Unicode coloré** : uniquement des composants SVG vectoriels monochromes (`stroke="currentColor"` / `fill="currentColor"`, esthétique Xilogravura).
- **Lexique** : Interdiction absolue du mot `Bateria` dans l'univers Maracatu (`Batuque` / `Baque`) et interdiction du mot `IA` dans l'interface utilisateur.

### C. Standards Studio DAW Pro (Audio & Mémoire)
- Déconnexion et destruction explicite (`.disconnect()`, `.dispose()`) de tout nœud Web Audio / Tone.js créé dynamiquement.
- Graphe audio stable en lecture (aucun recâblage `disconnect`/`connect` à la volée ; lissage sans clic via `rampTo` / `setTargetAtTime` sur 10–30 ms ; *choke groups* isolés par `trackId`).
- Vérité géométrique des calques *Ao Vivo* via `ResizeObserver` découplé hors RAF.

### D. Vérification Locale Obligatoire Avant Validation
1. `cmd /c "npx tsc --noEmit"` : 0 erreur TypeScript.
2. `cmd /c "npm run build"` : compilation Vite de production réussie.

---
## RÈGLE STRICTE DES PORTS LOCAUX (ÉCOSYSTÈME O GIRADOR)
- **Orquestrador** : `5170` | **Sequenciador** : `5174` | **Organizador** / **Mostrador** : `5175` | **Dançador** *(masqué si `SHOW_DANCADOR = false`)* : `5176` | **Cantador** : `5177` | **Afinador** : `5178`
- Interdiction de modifier le port local sans instruction explicite (`strictPort: true` obligatoire).
