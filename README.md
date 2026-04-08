# Forem Job Filter

Extension Web (Chrome/Firefox) pour filtrer les offres sur LeForem en temps reel.

## Fonctionnalites

- Blacklist (masquer les offres contenant certains mots)
- Whitelist (prioritaire, force l'affichage)
- Toggle ON/OFF du filtre
- Compteur live des offres masquees
- Ajout de mots-cles via Enter ou bouton Ajouter
- Suppression rapide via tags (bouton x)
- Sauvegarde automatique locale (storage navigateur)
- Compatible Chrome et Firefox

## Ce que l'extension ne fait pas

- Pas de regex
- Pas de mode casse sensible
- Pas d'import/export JSON

## Installation

### Chrome / Chromium

1. Ouvrir chrome://extensions/
2. Activer le mode developpeur
3. Cliquer sur Charger l'extension non empaquetee
4. Selectionner le dossier ForemJobFilter

### Firefox

1. Ouvrir about:debugging#/runtime/this-firefox
2. Cliquer sur Charger un module temporaire
3. Selectionner le fichier manifest.json du dossier ForemJobFilter

## Utilisation

1. Ouvrir une page de recherche LeForem
2. Ajouter des mots dans Blacklist pour masquer
3. Ajouter des mots dans Whitelist pour forcer l'affichage
4. Activer/desactiver le filtre avec le bouton principal

Regle de priorite:

- Si un mot de whitelist est present, l'offre reste visible
- Sinon, si un mot de blacklist est present, l'offre est masquee

## Architecture

- content.js:
  - Injection UI
  - Detection des cartes offre
  - Filtrage DOM en temps reel
  - Events utilisateur
- background.js:
  - Lecture/ecriture storage
  - Message routing loadState/saveState
- manifest.json:
  - Manifest V3
  - service_worker background.js
  - content script sur LeForem

## Structure

ForemJobFilter/
- manifest.json
- content.js
- background.js
- icon128.png
- README.md

## Persistance

La configuration est sauvegardee dans le storage local du navigateur:

- blacklist
- whitelist
- filterOptions.filterEnabled

## Qualite et perf

- Normalisation des mots (espaces, casse, caracteres invisibles)
- Deduplication des mots-cles
- MutationObserver avec debounce pour pages dynamiques
- Fallback de selecteurs pour robustesse DOM LeForem

## Limitations connues

- Cible actuellement uniquement LeForem
- Si LeForem change fortement son HTML, les selecteurs peuvent devoir etre ajustes

## Roadmap courte

- Stabiliser encore les selecteurs
- Ajouter event keydown a la place de keypress
- Option future multi-sites

## Licence

MIT
