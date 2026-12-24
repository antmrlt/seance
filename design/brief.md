# Brief : Séance

Statut : validé le 24 décembre 2026 (13 vagues ; remplace le premier brief, trop court)
Prochaine étape : version 2 de la direction retenue

## En une phrase
Une application pour une seule personne, sur son PC, qui sert à chercher et ajouter un film, suivre son arrivée et gérer les sources, en cachant complètement Radarr, Prowlarr, qBittorrent et srtmerger. Elle doit donner envie d'être ouverte, avec le calme d'une salle de projection privée.

## Pourquoi maintenant
- L'actuel fait générique : on dirait un modèle de tableau de bord, sans rapport avec le cinéma.
- Ce qui doit changer avant tout : **qu'on ait envie de l'ouvrir**.
- L'écran qui compte le plus : **recherche et ajout**.

## Public et situation
- Un seul utilisateur, le propriétaire du PC. Il connaît les outils derrière mais **veut les oublier**.
- Il ouvre Séance **juste après avoir entendu parler d'un film** (l'ajouter avant d'oublier) et **le soir, pour regarder** (vérifier qu'un film est prêt, choisir quoi voir).
- Vocabulaire : **celui du cinéma** (« version », « source », « prêt »), aucun mot technique visible.
- Ce qui le ferait retourner sur les outils d'origine : **ne pas voir l'état** d'un film sans cliquer, et **manquer de contrôle**.
- Usage **surtout à la souris**, fenêtre **en plein écran** sur un grand écran.

## Action principale, puis secondaire
- Principale : **chercher et ajouter un film**, plusieurs fois par semaine. Un clic suffit (Séance choisit la version) ; on peut déplier la liste des versions pour en prendre une précise.
- Secondaire : **suivre l'arrivée des films**. La zone n'apparaît que lorsqu'un film arrive. On y voit **chaque étape** : version trouvée, téléchargement, rangement, sous-titres.
- Les sources restent discrètes.

## Objections à lever
Avant d'ajouter, il se demande, et la grille de résultats doit y répondre :
- Est-ce le bon film (homonymes, remakes : année, réalisateur, affiche) ?
- L'aura-t-il en français, ou en VO avec des sous-titres français ?
- Est-il trouvable (sorti, une version existe) ?
- Quelle qualité, quelle taille sur le disque ?

## Caractère
- Émotion : **le calme cinéphile**, posé, soigné, cultivé.
- Ressemble à : **une salle de projection privée**, moderne, feutrée, un écran immense. Surtout pas un vieux palace à velours et dorures, ni un vidéoclub.
- Curseur : **usage familier, un détail fort**. On sait tout de suite s'en servir ; un seul élément mémorable signe l'app.
- Détail fort : **le moment où un film devient prêt** (son affiche s'illumine dans la bibliothèque).
- Ton : **direct et sobre**. « Film ajouté. » « Aucune version trouvée. »

## Goûts
- Aimé : **Apple TV** pour l'image du film en grand fond quand on ouvre un film ; **Letterboxd** pour les infos précises et sobres (année, réalisateur, durée en petit texte net). Pas retenu : les affiches immenses d'Apple TV, la grille serrée de Letterboxd.
- Détesté : **tout ce qui rappelle un tableau de bord** (cartes, badges colorés, jauges).
- Concurrents (Overseerr, Jellyseerr) : inconnus de l'utilisateur, ne pas s'y référer.
- Clichés interdits : **pellicule, bobines, clap** ; **velours rouge et dorures**.

## Existant
- Intouchable : **le nom « Séance »**, seulement.
- Peut évoluer : tout le reste, y compris l'icône (ticket et play, vert sombre).
- Peut passer en retrait : **l'espace disque et le ménage**. La vitesse maximale, le choix de la qualité et l'état des services restent à portée.
- Contenus réels : affiches, titres, années, durées, résumés et une grande image paysage par film, fournis par Radarr (TMDB).
- Ce qui gêne dans l'actuel : la mise en page (grille d'affiches + colonne de téléchargements à droite) et un rendu fade.

## Préférences visuelles exprimées
- Fond : **sombre, toujours**. Un seul thème.
- Couleur : **elle vient du film ouvert** (la fiche prend les teintes de son image). Ailleurs, interface neutre ; les affiches apportent la couleur.
- Actions : **ambre, la lumière du projecteur**.
- Matière : **lumière d'écran**. L'image du film diffuse un halo flou derrière la fiche. Pas de verre dépoli, pas de grain.
- Titres : **neutres et précis**, une linéale nette et serrée ; la typo s'efface derrière les images. Une **police gratuite incluse** dans l'app.
- Images : l'affiche dans les grilles ; l'image paysage pour la fiche et pour le film mis en avant.
- Ouverture : **la recherche d'abord**, puis la bibliothèque. **Pas de film mis en avant en grand** (malentendu corrigé après les directions : l'utilisateur ne veut pas du dernier film affiché en grand).
- Le champ central cherche **les films à ajouter** ; la bibliothèque a son propre filtre.
- Résultats : **grille d'affiches avec une ligne d'infos** sous chacune (année, réalisateur, repère VF ou sous-titres) ; le reste au survol.

## Mobile
- Référence : PC, plein écran.
- Téléphone : **un jour, toutes les fonctions**. Les écrans doivent être pensés pour le téléphone dès maintenant (repensés, pas réduits).

## Contraintes
- Technique : refonte en **React** (aujourd'hui : HTML, CSS et JavaScript sans dépendance, servis par un serveur Node sur 127.0.0.1).
- Langue : **français seulement**.
- Accessibilité : pas de besoin particulier déclaré ; contrastes lisibles et états qui ne reposent pas sur la couleur seule.
- Polices : gratuites, livrées avec l'app.

## Réponses des modules

### Refonte
- Ampleur : **repenser**. Nouvelle disposition et nouveau look ; les fonctions restent les mêmes.
- Navigation : **quelques écrans** (par exemple Bibliothèque, Téléchargements, Sources) avec un menu.

### Application
- Volume : **150 à 500 films** d'ici un an. Filtrer et chercher dans sa bibliothèque est nécessaire ; la grille doit tenir ce nombre.
- Fréquence : plusieurs ajouts par semaine.
- Suivi : voir chaque étape entre l'ajout et « prêt ».

## Contradictions tranchées
| Tension | Décision | Pourquoi |
|---|---|---|
| Ancien brief « clair et aéré » / envie « salle obscure » | Sombre, toujours | Salle de projection privée, calme cinéphile |
| Oublier les outils / garder le contrôle | Un clic par défaut, liste des versions dépliable | Ajout en quelques secondes sans retirer le contrôle |
| Grille d'affiches, détails au survol / doutes à lever avant d'ajouter | Une ligne d'infos sous chaque affiche, le reste au survol | Garde la grille sans cacher ce qui fait hésiter |
| Recherche au centre / film mis en avant | La recherche d'abord, le film juste dessous | L'écran le plus important est la recherche |
| Fenêtre unique (ancien brief) / quelques écrans | Quelques écrans avec un menu | Choix de l'utilisateur en vague 11 |

## Hypothèses (décidées sans l'utilisateur, avec la raison)
- Une fiche par film pour les détails (héritée de l'ancien brief) : garde la grille simple.

## Questions ouvertes
- Ce qui marche aujourd'hui et ne doit pas régresser (ajout en un clic, alertes avec bouton, suivi des sous-titres, ménage en un clic) : non répondu.
- Séries (Sonarr) ?
- Hors design : choisir une version précise, savoir à l'avance si un film est trouvable ou s'il aura des sous-titres français demandent des appels à Radarr que Séance ne fait pas encore.
- Hors design : l'accès depuis le téléphone suppose d'ouvrir Séance au réseau et d'ajouter une protection (aujourd'hui : 127.0.0.1, sans mot de passe).

## Intuitions (non décidées)
- Le risque accepté porte sur **la typographie** et **la lumière et le mouvement**. Avec des titres « neutres et précis », le risque typographique passerait plutôt par la taille et le contraste que par une police marquée.
- Trois pistes esquissées avant ce brief, sur une toile de travail :
  - « Le noir se fait » : fond noir chaud, les affiches comme seule lumière, un film prêt mis en avant. Proche du brief ; ses titres en capitales de fronton ne collent plus (titres neutres demandés).
  - « La cabine » : téléchargements en bandes de pellicule. **Écartée** (pellicule interdite).
  - « Le programme » : bibliothèque lue comme un programme de cinéma, fond velours. **Velours interdit** ; l'idée du programme reste possible sans lui.

## Direction retenue (après les 3 directions, 24 décembre 2026)
- Base : **1 · « L'écran »**, qu'il aime bien, mais qui ne fait **pas assez pro**.
- À prendre de **3 · « L'exposition »** : **sa barre du haut** (le menu en une ligne de texte discrète).
- Orientation : **plus « Netflix »**, c'est-à-dire la bibliothèque organisée en rangées d'affiches qu'on fait défiler, avec une finition de produit professionnel.
- Retiré : **le dernier film prêt affiché en grand** sous la recherche.
- Écartées : 2 · « Le générique » (non retenue) ; de la 3, on ne garde que la barre du haut.
- Interprétation de « Netflix », à confirmer en voyant la version 2 : rangées par état ou par thème, défilement horizontal, carte qui s'agrandit au survol avec les infos et les actions. Ni rouge Netflix ni bandes-annonces automatiques : l'ambre et le calme restent.

## Critères de réussite et d'échec
- Réussi si : ajouter un film prend **quelques secondes**, et il **ne rouvre plus jamais Radarr ni qBittorrent**.
- Raté si : **un tableau de bord sombre** (l'actuel passé en mode sombre, avec cartes, badges et colonnes), ou **trop théâtral** (effets, décor, clins d'œil qui font perdre le calme).
- Directions attendues ensuite : **3, dont une qui ose** (deux fidèles au brief, une qui s'en écarte franchement).
