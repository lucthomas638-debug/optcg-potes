# OPTCG entre potes

Petit site pour gérer sa collection One Piece Card Game et la comparer entre potes.

- Ajout par nom (anglais ou français), par numéro ou par liste
- Scanner sur téléphone et tablette : la lecture du numéro se fait sur l'appareil, aucune photo n'est envoyée
- Decks classés selon ce qu'on possède déjà, avec les cartes manquantes et qui peut les prêter
- Comparaison par lien, ou en direct dans un groupe

## Mettre en ligne
Settings, Pages, « Deploy from a branch », branche `main`, dossier `/ (root)`.

## Activer les groupes en direct
1. Dans un projet Supabase, exécuter `supabase/schema.sql`.
2. Copier l'URL du projet et la clé « publishable » dans `config.js`.

Le code d'un groupe suffit pour y entrer et voir les cartes de ses membres : ne le donner qu'à ses potes.

## Images
Le dépôt ne contient aucune image de carte. Chacun peut ajouter les siennes, qui restent sur son appareil.

## Crédits
Projet de fans, sans lien avec Bandai. Noms et caractéristiques des cartes : [Punk Records](https://github.com/buhbbl/punk-records), d'après le site officiel. ONE PIECE CARD GAME © Eiichiro Oda/Shueisha, Toei Animation, Bandai.
Lecture du texte : [Tesseract.js](https://github.com/naptha/tesseract.js), licence Apache 2.0 (dossier `vendor`).
