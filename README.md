# OPTCG Market

Petit site pour gérer sa collection One Piece Card Game, vendre ses cartes et en trouver.

- Recherche par nom (français ou anglais), numéro ou mots de la description, et ajout par liste
- Fiches en français et en anglais : nom, coût, puissance, contre, type et description
- Versions alternatives (v2, v3…) et cartes DON!! comptées à part
- Scanner sur téléphone et tablette : il lit le numéro, le nom, le coût et la puissance, puis cherche la carte dans le catalogue. Si elle existe en plusieurs versions, il les affiche toutes et attend ton choix. Il demande ensuite combien tu en as. La comparaison d'image ne sert qu'à proposer des cartes quand rien n'est lisible (DON!!, reflet). Tout se fait sur l'appareil, aucune photo n'est envoyée
- Decks classés selon ce qu'on possède déjà, avec les cartes manquantes et qui peut les prêter
- Comparaison par lien, ou en direct dans un groupe

## Mettre en ligne
Settings, Pages, « Deploy from a branch », branche `main`, dossier `/ (root)`. Avec un compte GitHub gratuit, le dépôt doit être public.

## Base Supabase
Le site utilise le projet `optcg-potes` (adresse et clé publique dans `config.js`, schéma dans `supabase/schema.sql`). Les tables des groupes sont fermées : tout passe par des fonctions. Le code d'un groupe suffit pour y entrer et voir les cartes de ses membres : ne le donner qu'à ses potes. Un projet gratuit se met en pause après une semaine sans visite.

## Images
`img/*.webp` contient les images des cartes, rangées par paquets d'environ 1 Mo, et `data/images.json` dit où trouver chacune. Le site ne charge que les paquets affichés. On peut aussi importer ses propres images, qui restent sur l'appareil : `OP01-016 Nami.webp`, `OP01-016 Nami v2.webp`, `DON!! Kyros.webp`.

## Données
- `data/cards.json` : noms, coûts, puissances et types
- `data/textes.json` : descriptions. Le dernier champ vaut 1 si le texte français est officiel, 0 si c'est une traduction non officielle (carte jamais sortie en français)
- `data/empreintes.bin` et `.json` : résumé de chaque illustration en 14 x 20 couleurs, pour le scanner. Il ne permet pas de retrouver l'image

## Crédits
Projet de fans, sans lien avec Bandai. Noms et caractéristiques des cartes : [Punk Records](https://github.com/buhbbl/punk-records), d'après le site officiel. ONE PIECE CARD GAME © Eiichiro Oda/Shueisha, Toei Animation, Bandai.
Lecture du texte : [Tesseract.js](https://github.com/naptha/tesseract.js), licence Apache 2.0 (dossier `vendor`).
