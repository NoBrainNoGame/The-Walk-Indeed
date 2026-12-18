# The Walk, Indeed — Game Design Document (GDD)

> **Document vivant** : ce fichier évolue en parallèle du code. Toute nouvelle fonctionnalité (mécanique, entité, scène, arme, règle de survie, UI) doit mettre à jour la section correspondante ici.
>
> Sources initiales : code existant dans `src/` + vision posée lors du stream Twitch fondateur ([vod-2321626013-transcript.md](./vod-2321626013-transcript.md)).
>
> Plan de développement par phases : [roadmap.md](./roadmap.md).

---

## 1. Pitch & Vision

**The Walk, Indeed** est un jeu de survie zombie 2D en vue de dessus / plongée, fortement inspiré de *The Walking Dead* (noms parodiés pour éviter tout problème de licence).

- **Boucle principale** : Explorer un monde ouvert généré procéduralement autour du joueur, récolter des ressources, recruter (ou affronter) d'autres survivants, assigner des rôles tactiques à sa troupe et bâtir/défendre un camp face à un afflux continu de zombies attirés par le bruit.
- **Objectif à long terme** : faire grandir son groupe jusqu'à peser sur le monde, et accomplir des **voies de victoire** (diplomatique, criminelle, commerciale, religieuse, scientifique, …) décrites en [section 8](#8-fin-de-partie--voies-de-victoire). Une victoire **ne termine pas la partie** : plus une partie dure et grandit, plus elle est gratifiante.
- **Ton visuel & sonore** : Sombre, tendu, zombies inquiétants (pas cartoon), musique et sons **synthétisés en direct** par le jeu (WebAudio, cf. [section 7.1](#71-audio)).

---

## 2. État d'avancement global

Légende :
- `[x]` **Implémenté** dans le code actuel
- `[~]` **Ébauché / Partiel**
- `[ ]` **Prévu** (à concevoir et coder)

---

## 3. Monde & Génération procédurale

- `[x]` **Monde ouvert infini par graine (*seed*)** : génération déterministe autour du joueur (style *Minecraft*) sans avoir à stocker toute la map en sauvegarde.
  - **Graine** : tirée au hasard à chaque nouvelle partie, affichée dans le HUD et à l'écran de game over ; `?seed=123` dans l'URL rejoue un monde précis. PRNG `mulberry32` et hachage de coordonnées `hash2d` (`src/utils/random.ts`), bruit de valeur fractal (`src/world/noise.ts`).
  - **Chunks** de `CHUNK_TILES` = 16×16 tuiles de 48 px (`src/world/generation.ts`, fonction pure testée) : sol, décor et variante visuelle de chaque tuile. `Terrain` (`src/world/Terrain.ts`) affiche les chunks autour de la caméra (`CHUNK_LOAD_MARGIN`, au plus `CHUNK_LOADS_PER_FRAME` par frame, les plus proches d'abord), retire les chunks lointains (`CHUNK_UNLOAD_MARGIN`) et oublie leurs données au-delà de `CHUNK_DATA_KEEP_RADIUS` (elles se régénèrent à l'identique).
  - **Biomes** : altitude → lacs (`WATER_LEVEL`) bordés de sable (`SHORE_LEVEL`) ; humidité → forêts denses de feuillus et sapins (`FOREST_LEVEL`, `TREE_CHANCE_IN_FOREST`), plaques de terre (`DIRT_LEVEL`) ; prairie ailleurs, avec herbes hautes, fleurs, arbres et rochers isolés.
  - **Points d'intérêt d'avant l'épidémie** (`src/world/roads.ts`, `RoadNetwork`) : une grille irrégulière de cellules de `POI_CELL_TILES` = 112 tuiles porte au plus un lieu chacune (`POI_CHANCE` = 82 %, jamais dans l'eau), placé au hasard dans sa cellule : **ville fantôme** (36 %), ferme, station-service, hôpital, commissariat, école, avant-poste militaire, chacun avec un nom seedé (*Lakefield*, *Cedarville*…), un rayon et un nombre de bâtiments. Une ville fantôme est toujours à l'origine (on démarre sur sa place).
  - **Routes reliant les lieux comme un plan de métro** : deux lieux à moins de `ROAD_MAX_LENGTH` = 230 tuiles sont reliés si **aucun troisième n'est plus proche des deux** (graphe de voisinage relatif, qui contient l'arbre couvrant minimal : tout est relié, avec quelques boucles mais sans liaisons redondantes). Chaque route part du **bout d'une rue** du lieu, la plus proche de sa destination, et serpente entre ses deux extrémités (deux arcs seedés qui s'annulent aux bouts, jusqu'à 18 tuiles d'écart). Les villes ont une grand-rue et une rue transversale qui se croisent sur la place, plus une ou deux rues de derrière ; les autres lieux une allée. Routes larges de 3 tuiles avec marquage central en pointillés, tracées à la demande par carrés de `ROAD_RASTER_TILES` = 32 tuiles. Elles traversent les lacs (ponts).
  - **Bâtiments** (`WorldGenerator.buildingsOf`) : alignés **le long des rues** de chaque lieu, des deux côtés, porte sur la rue, séparés de 1 à 3 tuiles, jamais sur une route, dans l'eau ou collés à un autre (taille et nombre selon le lieu : jusqu'à 24 maisons de 8 à 12 tuiles dans une ville, un grand bâtiment pour un hôpital). Ils sont rangés par blocs de `ROAD_SPACING` = 40 tuiles (coin haut-gauche) pour les requêtes. Le **mobilier dépend du lieu** : armoires (soins) à l'hôpital, caisses (matériaux, armes) à la ferme et à l'avant-poste, frigos à la station-service et à l'école (`FURNITURE`). Porte de 2 tuiles (`BuildingLayout`, déterministe).
  - **Annonce des lieux** : en entrant dans un lieu, une notification donne son type et son nom (*Ghost town: Lakefield*).
    - **Pièces** : l'intérieur est découpé récursivement (jusqu'à 3 niveaux) par des cloisons percées chacune d'un passage d'une tuile ; une cloison ne bouche jamais une porte et chaque tuile de sol reste accessible (vérifié, sinon l'étage reste d'un seul tenant).
    - **Fenêtres** (`Ground.Window`) : peu nombreuses (une tuile de mur extérieur sur `WINDOW_SPACING` = 5 au rez-de-chaussée, `UPPER_WINDOW_SPACING` = 3 à l'étage), jamais aux angles, à côté d'une porte ou au bout d'une cloison. Elles bloquent le passage et la vue, **sauf pour quelqu'un qui s'en approche** (à `WINDOW_PEEK_TILES` = 1 tuile, en diagonale comprise) : il voit à travers, dedans comme dehors.
    - **Fenêtres brisées** (`Ground.BrokenWindow`) : une balle qui traverse une fenêtre la brise (on peut donc **tirer à travers une fenêtre**, le verre éclate sur le chemin), et un zombie qui chasse une proie de l'autre côté la frappe (`WINDOW_HITS` = 4 coups au rythme de ses attaques, avec bruit de choc, puis de verre brisé). Une fenêtre brisée devient une **entrée** : transparente, franchissable plus lentement qu'une porte (`WINDOW_CLIMB_SPEED` = 0,3 × la vitesse), mais **impossible à escalader pour les rampants** (zombies sans jambes) **et les blessés** (moins de `WINDOW_CLIMB_MIN_HEALTH` = 35 % de PV, amputés d'une jambe, à terre) : le suivi de chemin (`PathFollower.climb`) les fait passer par la porte. Les zombies en chasse planifient leur chemin à travers les fenêtres intactes pour les casser (`PathFollower.smash`). Tuile `window-face-broken` (trou sombre et éclats). Les fenêtres brisées sont gardées dans la sauvegarde (`GameSave.broken`) et se démontent comme les autres.
    - **Étages** : une maison d'au moins `UPPER_FLOOR_MIN_AREA` = 90 tuiles a `UPPER_FLOOR_CHANCE` = 55 % d'avoir un étage, avec ses propres pièces, fenêtres et meubles. Un **escalier** (`Ground.Stairs`, tuiles `stairs-up` / `stairs-down`) dans un coin de pièce relie les deux niveaux : marcher dessus mène au même endroit de l'autre étage (`Character._takeStairs`). Les étages vivent dans une copie lointaine de la grille, décalée de `LEVEL_OFFSET_TILES` = 65 536 tuiles vers l'est (`src/world/levels.ts`) : autour, le **vide** (`Ground.Void`, infranchissable, transparent) montre le sol d'en bas assombri. Le suivi de chemin passe par l'escalier quand le but est à un autre étage (la troupe suit son chef en haut), et l'évite sinon ; la caméra coupe au lieu de glisser. Vu d'en haut, les zombies et pillards apparaissent toujours au sol, les bruits faits à l'étage attirent les zombies dans la maison, et l'éloignement se mesure au sol (`groundDist`).
  - **Collisions** : eau, murs, arbres et rochers sont bloquants pour les survivants comme pour les zombies. Boîte de collision carrée aux pieds (`CHARACTER_COLLISION_HALF_SIZE`, `CHARACTER_COLLISION_OFFSET_Y`), déplacement axe par axe pour glisser le long des obstacles (`src/world/collision.ts`). Un zombie errant qui bute contre un obstacle change de cap. **Espace personnel** : un cercle de `CHARACTER_FEET_RADIUS` = 10 px autour des pieds de chaque personnage debout (survivants, zombies, rampants compris ; pas les corps au sol) ; deux personnages qui se chevauchent s'écartent chaque frame (`separation()`, `SEPARATION_STRENGTH` = 0,5, au plus `SEPARATION_MAX_PUSH` = 3 px, sans traverser les obstacles), si bien que la troupe et les hordes ne s'empilent plus. Le suivi de chemin (`PathFollower`) ne va en ligne droite que si **toute la boîte des pieds** passe (trois rayons : centre et bords), sinon il prend le chemin A*, ce qui évite de rester coincé sur un coin de mur. Les tirs s'arrêtent sur le premier obstacle (pas sur les corps, qu'ils traversent). Survivants et zombies apparaissent toujours sur une case libre (`SPAWN_ATTEMPTS`).
  - **Tileset nocturne** pixel art généré par `tools/sprites/tiles.py` (`public/assets/tiles/tiles.png/json`), dans la palette de l'écran titre (nuit violette, tramage Bayer, fenêtres ambrées) : herbe ×3, sol de forêt ×2, terre ×2, sable, eau animée avec reflets de lune (2 frames, `WATER_FRAME_MS`), route ×3 (marquages ambrés), plancher ×2, **murs en autotiles façon RPG Maker** : chaque tuile de mur (ou de fenêtre) est composée de 4 quarts (`wq-<type>-<coin>`), chacun choisi d'après les voisins de son coin (côté, vertical, diagonale) : `outer` (bout isolé), `hedge` / `vedge` (bord), `inner` (angle rentrant), `full` (plein) ; un mur dont la case du dessous est dégagée montre sa **face en briques** dans sa moitié basse (`face-mid` / `face-end`). Les murs voisins se raccordent donc en un vrai mur continu (`Terrain._showWall`). Les fenêtres ne sont **pas peintes sur le dessus des murs** : seule une façade de briques visible en montre une (`window-face-lit` / `-dim`) ; elles se repèrent surtout à la **lumière qui les traverse** (`Terrain._showWindowLight`, texture tramée `light-beam` en mélange additif, sous les personnages) : le clair de lune bleuté entre dans la pièce, et la lumière ambrée d'une fenêtre allumée (éclairage intérieur) déborde dehors, escaliers montant et descendant, et décors hauts (feuillu, sapin, rocher) triés en profondeur avec les personnages. Fond et brouillard `0x0b0716`.
- `[x]` **Persistance différentielle** (`src/world/save.ts`) : la map se régénère depuis la seed ; seuls la seed, le temps de jeu, les kills, les **meubles ouverts** (et ce qu'il y reste), les **cases démontées**, les **structures du camp** (type, case, PV, avancement, matériaux payés) et l'**état de la troupe** (preset, position, PV, satiété, sac, arme en main, membres perdus, état, morsure/infection, hémorragie, connaissances apprises, préférences, ordre, incarné) sont sauvegardés en JSON dans `localStorage` (clé `the-walk-indeed:save`, `SAVE_VERSION` = 1).
  - Sauvegarde automatique toutes les `AUTOSAVE_MS` = 20 s, à l'ouverture du planificateur, au retour au titre et à la fermeture de l'onglet (`beforeunload`). La sauvegarde est effacée à la mort de toute la troupe et quand on lance une nouvelle partie.
  - `[ ]` Pas encore sauvegardés : mémoire du brouillard, zombies présents, liste de tâches, leçons en cours (les zombies réapparaissent autour).
- `[~]` **Couches de rendu (`Survival`)** : `[x]` `floorStage` (tuiles de sol par chunk), `floorEffectsStage`, `effects.groundStage` (cadavres et flaques de sang), `characterStage` (personnages, arbres et rochers triés par `zIndex`), `effects.airStage` (explosions de tête, giclées, flash de tir, textes flottants), brouillard, `debugStage`, les marqueurs de plan et les bulles d'actions (`ActionPrompts`), `[ ]` `skyStage` (oiseaux, fumée) reste à peupler.
- `[x]` **Ligne de vue & mémoire** (`src/world/vision.ts`, `src/world/FogOfWar.ts`) : le joueur ne voit que ce que ses survivants voient.
  - Chaque survivant capable d'agir voit jusqu'à `VISION_RADIUS_TILES` = 13 tuiles ; les **murs** et les **arbres** bloquent la vue (ils sont vus, pas ce qu'il y a derrière). Lancer de rayons sur la grille, recalculé tous les `VISION_INTERVAL_MS` = 100 ms, vision partagée par toute la troupe. Un survivant évanoui ou mort ne voit plus rien.
  - **Jamais vu** : noir complet (sol, murs, meubles, personnages).
  - **Déjà vu, hors de vue** : le terrain reste affiché de mémoire, assombri (`REMEMBERED_FOG_ALPHA`). Les **personnages** (zombies, et plus tard les PNJ) restent figés à l'endroit où on les a vus et s'estompent en `CHARACTER_MEMORY_MS` = 2 s ; les **meubles** s'estompent ensuite en `FURNITURE_MEMORY_MS` = 30 s ; murs, sols et arbres restent en mémoire.
  - Les survivants du joueur restent toujours visibles. Le brouillard est une texture de 16×16 pixels par chunk, agrandie sans lissage (un pixel par tuile, rendu pixel art). `[ ]` La mémoire des tuiles explorées n'est pas encore sauvegardée.
- `[x]` **Caméra (`src/world/Camera.ts`)** : suit le survivant sélectionné avec un lissage exponentiel (`CAMERA_SMOOTHING`) ; le monde est en coordonnées monde, la caméra expose le rectangle visible (`camera.view`). Culling automatique via le `CullerPlugin` de Pixi.
- `[x]` **2.5D façon Pokémon Platine** :
  - **Sol incliné** : un filtre de perspective (`src/world/PerspectiveFilter.ts`, mêmes formules côté CPU dans `src/world/perspective.ts`) penche le monde comme une caméra qui regarde en biais : la rangée du bas de l'écran est agrandie de `1 + PERSPECTIVE_TILT` (0,35), le haut montre plus de monde (les routes fuient vers l'horizon). Échantillonnage au plus proche pour garder le pixel art net. L'interface (HUD, planificateur, dialogues) n'est pas inclinée. Les clics et le survol passent par `Survival.screenToWorld` / `worldToScreen` ; les bulles d'actions sont posées à l'écran (`ActionPrompts.panelLayer`) à l'aplomb de leur sujet projeté, pour être cliquées là où on les voit ; cliquer un membre de la troupe passe par la scène (`_troopMemberAt`). `PERSPECTIVE_TILT` = 0 rend la vue de dessus.
  - **Éléments debout non inclinés** (`src/world/Upright.ts`) : seul le sol (tuiles, lumières, flaques, cadavres, brouillard) passe par le filtre. Tout ce qui se tient debout — personnages, arbres, meubles, structures du camp, véhicules — est dans `characterStage`, hors filtre : chaque sprite est planté droit sur le point de l'écran où se projette son ancrage (ses pieds) et n'est qu'agrandi par le grossissement local (`exp(tilt·y)`), sans déformation en trapèze. Les **murs** (une rangée par ligne de chunk, hauteur `WALL_HEIGHT` = ½ tuile) et les **maisons fermées** (une boîte de `STOREY_HEIGHT` par étage) sont de vrais volumes (`src/world/Volume.ts`, maillage texturé reprojeté sommet par sommet à chaque image) : le dessus (chapeau en autotile, ou toit) suit la perspective en ligne continue, la face sud se dresse, et le **flanc tourné vers le centre de l'écran** (face est à gauche, face ouest à droite) apparaît avec ses briques et ses fenêtres. Les arêtes verticales fuient en s'écartant du centre (`PERSPECTIVE_LEAN` = 0,0012 par px de hauteur et de distance), comme vues d'une caméra en plongée. Les entités continuent d'écrire des positions monde ; la passe de projection, juste avant le rendu, les convertit. Comme ces éléments sont au-dessus du calque de brouillard, la passe applique aussi le brouillard par tuile (`FogOfWar.tileState`) : caché si jamais vu, assombri si seulement mémorisé (les volumes trient leurs faces par tuile entre un maillage normal et un maillage assombri). Les effets en l'air, marqueurs de plans et jauges au-dessus des têtes sont dans un second calque incliné (`Survival.overlay`) dessiné par-dessus.
  - **Bâtiments entiers** (`src/world/Rooftops.ts`) : **tant qu'aucun survivant n'a de ligne de vue vers l'intérieur**, une maison s'affiche en volume : sa **façade** sud en briques sur un étage par niveau (`STOREY_HEIGHT` = 1 tuile ; porte, fenêtres allumées ou éteintes du bon niveau ; tuiles `facade-*`) et son **toit** à deux pans (`roof-n` éclairé par la lune, `roof-ridge`, `roof-s` dans l'ombre) posé au-dessus des murs, qui cache l'intérieur et ce qui se trouve derrière (tri en profondeur avec les personnages). Dès qu'un survivant y entre ou voit dedans (porte, fenêtre), le toit et la façade s'effacent en fondu (180 ms) pour montrer les pièces en coupe. Une maison fermée déjà aperçue lève le brouillard sur son volume (`FogOfWar.lifted`, à la clarté de son mur le plus visible) sans que l'intérieur compte comme vu. Rien n'est dessiné quand la caméra est à l'étage.
- `[x]` **Véhicules** (`src/data/vehicles.ts`, `src/world/Vehicle.ts`, règles pures et placement dans `src/world/driving.ts`, sprites générés par `tools/sprites/vehicles.py` dans `public/assets/vehicles/` : chaque véhicule est un **petit modèle en voxels** (une pile de tranches horizontales : roues, caisse, capot, habitacle vitré, toit ; moto, vélo et cheval aussi, le cheval avec 2 foulées) rendu en **`VEHICLE_ANGLES` = 16 orientations** par *sprite stacking* (chaque tranche tournée puis dessinée un pixel plus haut que la précédente), avec contour et ombre ; l'ancre de chaque frame est le milieu de l'emprise au sol) :
  - **Types** : **voiture** (4 places, 2 tuiles de long, rapide, réservoir 40 L, bruyante : volume 4), **moto** (2 places, 12 L, volume 3,5), **vélo** (1 place, sans essence, silencieux), **cheval** (2 places, sans essence, bruit de galop 1,5, ne tombe jamais en panne et s'arrête net devant un mur au lieu de s'écraser). Couleurs tirées de la seed (teinte du sprite).
  - **Placement seedé par chunk** (`rollVehicles`) : `ROAD_VEHICLE_CHANCE` = 30 % d'une voiture (72 %) ou d'une moto garée sur la route, `BIKE_CHANCE` = 12 % d'un vélo près d'une maison, `HORSE_CHANCE` = 5 % d'un cheval dans un pré. Les véhicules apparaissent quand leur chunk est vu ; garés, ils bloquent le passage (collisions et chemins).
  - **États** (`vehicleCondition`) : **en état** (essence entre 25 et 75 % du réservoir), **à sec** (roule mais réservoir vide : il faut un **jerrican**, `fuel`, +`JERRYCAN_LITERS` = 10 L), **en panne** (avant détruit : réparable), **épave** (« foutue » : irréparable, à dépouiller). Pour les voitures et motos : ~30 % en état, 25 % à sec, 23 % en panne, 22 % épaves ; 30 % des vélos sont en panne.
  - **Interaction (`F` à côté)** : épave → **récupérer** (1 à 3 ferrailles, 50 % de pièces détachées, 25 % de jerrican, une seule fois) ; en panne → **réparer** (`VEHICLE_REPAIR_MS` = 8 s sans bouger, la connaissance `mechanics` et 1 **pièce détachée** `spareParts` pour un moteur ; n'importe qui avec 1 ferraille pour un vélo) : avant remis à neuf, carrosserie à 60 % au moins ; à sec avec un jerrican → **faire le plein** ; sinon **monter**. Voitures et motos demandent la connaissance `driving` (« Can't drive »). L'indice en bas de l'écran annonce l'action (`F DRIVE THE CAR`, `CAR: NEEDS A MECHANIC`, …).
  - **Conduite arcade** (façon GTA vu de dessus) : `Z` accélère, `S` freine puis recule (jusqu'à `VEHICLE_REVERSE_SHARE` = 40 % de la vitesse max), `Q`/`D` braquent par rapport au véhicule (d'autant plus qu'il roule, inversé en marche arrière). Le véhicule a une vraie vitesse (`Vehicle.velocity`) distincte de son cap : l'adhérence (`grip` par type : voiture 0,11, moto 0,17, vélo 0,3, cheval 0,35) ramène la glisse latérale dans l'axe. **Frein à main** (`Espace` ou l'action) : braquage ×1,5 et adhérence `VEHICLE_HANDBRAKE_GRIP` = 0,02 pour **drifter**. Au-delà de `VEHICLE_SKID_SLIDE` = 1,4 de glisse, des **traces de pneus** restent au sol (`Effects.skidMark`, 300 max, 8 s) avec un crissement. Contre un mur, le véhicule **rebondit** (`VEHICLE_BOUNCE` = 0,35) axe par axe au lieu de s'arrêter net. La caméra **anticipe** la trajectoire (`CAMERA_LOOKAHEAD_FRAMES` = 22). Sans conducteur, il ralentit seul (`VEHICLE_FRICTION`). Le moteur consomme `consumption` L par tuile, fait du bruit toutes les `NOISE_REPEAT_MS` et a un **son de moteur** dont le régime suit la vitesse. Le sprite prend **l'orientation la plus proche du cap** parmi les 16 : le véhicule pivote dans les virages et les drifts (la boîte de collision reste alignée sur l'une des 4 directions).
  - **Passagers** : en montant, les membres de la troupe à moins de `BOARD_RANGE` = 4 tuiles montent aussi tant qu'il y a des places ; ils sont invisibles, intouchables (ni morsures ni coups) et suivent le véhicule. `F` fait descendre : le conducteur fait descendre tout le monde et le véhicule reste garé là ; un passager incarné descend seul.
  - **Accidents** : percuter un obstacle au-delà de `CRASH_MIN_SPEED` = 2,5 abîme l'**avant** (jusqu'à `CRASH_DAMAGE` = 70 à pleine vitesse, la carrosserie en prend la moitié) : avant à 0 → **en panne** (sprite à l'avant enfoncé), carrosserie à 0 → **épave**. Au-delà de `CRASH_INJURY_SPEED` = 5, les occupants sont blessés (jusqu'à `CRASH_INJURY` = 30). Gerbe d'éclats, « CRASH! » et bruit.
  - **Écraser des zombies** : au-delà de `RUN_OVER_MIN_SPEED` = 2, les zombies touchés par la carrosserie prennent vitesse × `RUN_OVER_DAMAGE_PER_SPEED` = 14 dégâts (moitié à cheval) et freinent le véhicule.
  - **Sauvegarde** : les véhicules déplacés, abîmés, remplis ou dépouillés sont gardés (`GameSave.vehicles`), les autres se régénèrent à l'identique.
- `[ ]` **Événements aléatoires** : apparition dynamique d'événements sur la map (loot de matériel, rencontres de survivants, dangers).

---

## 4. Personnages, Troupe & Diplomatie

### 4.1 Survivants & Caractéristiques
- `[x]` **Presets de survivants** (`src/data/characters.ts`), chacun avec un **métier d'avant** :
  - `rick` — **Nick Grimes**, ancien policier (leadership, métabolisme, combat rapproché, charisme)
  - `carl` — **Charles Grimes**, étudiant (diplomatie, charisme, leadership)
  - `daryl` — **Larry Dixon**, mécanicien (métabolisme, santé mentale, leadership)
- `[x]` **10 caractéristiques chiffrées (0–100)** (`src/data/characteristics.ts`) : `diplomacy`, `leadership`, `closeCombatSkill`, `charisma`, `metabolism`, `socialEngineering`, `mentalHealth`, `strength` (force), `dexterity` (dextérité), `firearmHandling` (maniement des armes à feu). Elles **n'évoluent pas**. Les trois dernières pèsent sur le combat (cf. 5.2), `leadership` et `mentalHealth` sur la panique (cf. 4.2).
- `[x]` **Connaissances** (`src/data/knowledges.ts`) : capacités **sans niveau**, on les a ou non :
  - `firstAid` (premiers secours), `medicine` (formation médicale complète) ;
  - `mechanics` (moteurs, véhicules, machines), `engineering` (structures solides), `electricity` (groupes électrogènes, réseaux) ;
  - `hunting` (chasse, pistage, dépeçage), `cooking` (cuisine et conservation), `farming` (cultures, élevage) ;
  - `gunsmithing` (entretien et modification d'armes, munitions), `driving` (voitures, camions, engins), `lockpicking` (ouvrir une serrure sans bruit).
- `[x]` **Métiers d'avant** (`src/data/backgrounds.ts`) : ils donnent les connaissances de départ.

  | Métier | Connaissances |
  |---|---|
  | Civil, étudiant | — |
  | Policier, pompier | `firstAid`, `driving` |
  | Soldat | `firstAid`, `gunsmithing` |
  | Infirmier, médecin | `medicine` |
  | Mécanicien | `mechanics` |
  | Ingénieur | `engineering` |
  | Chasseur | `hunting` |
  | Cuisinier | `cooking` |
  | Agriculteur | `farming`, `driving` |
  | Électricien | `electricity` |
  | Armurier | `gunsmithing` |
  | Routier | `driving`, `mechanics` |
  | Cambrioleur | `lockpicking` |

- `[x]` **Enseignement** (`src/world/Knowledges.ts`, `Survivor.startLesson`) : une connaissance peut s'apprendre auprès d'un autre personnage **si toutes ces conditions sont réunies** :
  1. l'élève en a **personnellement besoin** (`knowledges.needs`, cf. déclencheurs ci-dessous) ;
  2. le professeur **la possède** ;
  3. l'élève a appris **moins de 3 connaissances** par enseignement (celles de son métier ne comptent pas) ;
  4. l'élève **suit le professeur pendant 10 minutes** (temps réel, pause exclue). Le temps ne compte que si l'élève reste à moins de `LESSON_FOLLOW_DISTANCE` (3 tuiles) du professeur ; s'éloigner suspend la leçon sans la remettre à zéro. Si le professeur meurt, la leçon est annulée.
  - `[x]` La leçon se lance depuis le planificateur (ligne *Lesson*, seules les leçons possibles sont proposées) ; l'élève reçoit l'ordre *Take a lesson* et, en mode auto, suit son professeur. La progression s'affiche dans le planificateur et la liste de la troupe.
- `[~]` **Déclencheurs du besoin personnel** (liste extensible) : `[x]` une amputation ratée sans formation médicale donne le besoin de `firstAid` ; `[x]` recevoir l'ordre *Medic* sans formation médicale donne le besoin de `firstAid` ; `[ ]` les autres déclencheurs :
  - **Ordre ou rôle** qui exige la connaissance : ex. assigné à l'infirmerie → besoin de `medicine` ; assigné au potager → besoin de `farming`.
  - **Événement vécu** : ex. avoir vu un proche mourir faute de soins → besoin de `firstAid` ; être resté bloqué devant une porte verrouillée → besoin de `lockpicking`.
- `[x]` **Troupe de départ** : la partie démarre avec **Nick Grimes** (incarné), **Charles Grimes** et **Larry Dixon** à côté de lui.
- `[x]` **Contrôle d'un seul personnage à la fois** (`src/world/Survivor.ts`, `Survival.ts`) : le survivant incarné (`OutlineFilter` rouge) obéit au clavier/manette ; on change de personnage incarné avec `W`/`X` (précédent/suivant), `LT`/`RT` à la manette, ou en cliquant un survivant. Si l'incarné tombe, la main passe au premier survivant encore capable d'agir. Tous les autres membres sont en **mode auto** (`src/world/SurvivorBrain.ts`), selon leur configuration dans le planificateur (cf. 4.2). Quitter un personnage réancre son ordre là où il se trouve.

### 4.2 Recrutement, États & Diplomatie
- `[x]` **Rencontres & Recrutement** (`src/data/strangers.ts`, `src/world/StrangerBrain.ts`, `src/world/diplomacy.ts`, `src/ui/Dialogue.ts`) :
  - **Inconnus dans le monde** : chaque chunk vu pour la première fois a `STRANGER_CHUNK_CHANCE` = 12 % de chances d'abriter quelqu'un (pas à moins de 20 tuiles du départ), tiré de la seed : un même monde contient toujours les mêmes personnes, moins celles déjà recrutées ou mortes (gardées dans la sauvegarde). 35 % (`PARODY_CHANCE`) sont des **personnages parodiques uniques** : *Glen Ree* (ancien livreur de pizza, amical), *Michelle* (sabreuse silencieuse, méfiante), *Herschel Greenly* (vétérinaire, médecine, méfiant), *Megan* (batte barbelée, hostile). Les autres sont **générés** (nom, métier, caractéristiques et équipement seedés) : 45 % amicaux, 40 % méfiants, 15 % hostiles. Sprites dédiés (`glen`, `michelle`, `herschel`, `megan`, `drifter`, `wanderer`, `raider`, `thug`, et leur version zombie).
  - Un inconnu vit sa vie (`StrangerBrain`) : il traîne autour de son point (3 tuiles), se défend contre les zombies à moins de 4 tuiles, n'a pas faim. Il est caché par le brouillard comme les zombies et les zombies le mordent aussi (il se relève en zombie).
  - **Parler** : survoler un inconnu affiche son nom et son humeur (puis sa confiance), et `TALK` / `TALK 9M` par membre (tâche `talk` : il y va puis ouvre le dialogue à moins de `TALK_RANGE` = 2,5 tuiles). Le **dialogue met le jeu en pause** ; `Z`/`S` ou souris pour choisir, `Entrée` valider, `Échap` partir.
  - **Questions emblématiques** : *« How many walkers have you killed? »*, *« How many people have you killed? »*, puis *« Why? »* si la troupe en a tué (ou s'il a démasqué un mensonge). Les réponses sont construites à partir du **vrai bilan** de la troupe (zombies tués, humains tués) : une vraie, des mensonges tentants. Un mensonge est démasqué avec une chance de 25 % + (`socialEngineering` de l'inconnu − celui de l'orateur) / 150 (entre 5 et 90 %) : −25 de confiance ; cru, il rapporte comme une vérité flatteuse.
  - **Confiance** de départ : amical 40, méfiant 15, +(`charisma` − 50) / 5 de l'orateur. Sous −30 à la fin, il chasse la troupe et devient hostile.
  - **Dialogues doublés** (`src/data/voices.ts`, `src/audio/voice.ts`) : chaque inconnu a une voix (Glen, Michelle, Herschel, Megan, ou celle de son type généré) et des répliques écrites pour son caractère (salut, réactions vraie / douteuse / mensonge démasqué, refus de parler, *Join us* accepté ou refusé, marché conclu, agression, adieu, présentation, conseils). Les 160 fichiers `public/assets/voices/<voix>-<réplique>.mp3` (8 voix × 20 répliques) sont générés avec ElevenLabs : une prise par voix (`eleven_v4`, répliques séparées par `[long pause]`), transcrite avec horodatage des mots (`eleven_scribe_v1`) puis découpée réplique par réplique par `tools/voices/split.py <voix> <prise.mp3> <words.json>` (normalisation, fondus). S'il manque un fichier, un **murmure rétro** synthétisé (onde carrée à la hauteur de la voix) accompagne le texte.
  - **Issues** : *Join us* (chance = (confiance + `diplomacy`/5 + `leadership`/10 − 4 × taille de la troupe) %, 95 % max, troupe limitée à `MAX_TROOP_SIZE` = 8 ; un refus est définitif) → il rejoint la troupe avec son ordre *Follow* et sa propre carte ; *Trade* (il donne une partie d'un de ses stocks contre un aliment, des munitions ou un bandage qui lui manque, d'autant plus que l'orateur est diplomate et la confiance haute) ; *Who are you?* (il se présente), *Any advice?* (deux conseils en alternance) ; *Attack* (il devient hostile avec son groupe) ; *Leave*. Un recrutement réussi se conclut par sa réplique d'accueil. Reparler à un inconnu revient directement à ces choix.
  - **Combat entre humains** : les coups et les balles touchent les humains hostiles (×`HUMAN_HIT_DAMAGE_FACTOR` = 0,6). Frapper un inconnu le rend hostile. Tuer un inconnu donne son équipement au tueur (ce qui rentre dans le sac) et compte dans le bilan *humains tués* ; tuer quelqu'un qui ne nous voulait pas de mal (attaqué en premier) laisse le tueur **choqué** pendant `SHAKEN_MS` = 2 min (santé mentale −30, il panique plus facilement). Les caractéristiques, elles, n'évoluent jamais.
- `[x]` **Pillards** : une fois le feu de camp bâti, toutes les `RAID_INTERVAL_MS` = 5 min (première fois à 6 min de jeu), un groupe de 2 à 3 pillards hostiles apparaît hors de l'écran et marche sur le camp (*« Raiders are coming for the camp! »*). Ils chassent les membres à moins de 14 tuiles, tirent s'ils ont un pistolet chargé, et cassent les structures qui leur barrent la route (`RAIDER_STRUCTURE_DAMAGE` = 15). La troupe en mode auto les détecte et riposte comme contre les zombies.
- `[~]` **États exclusifs des personnages (gestion de troupe)** :
  - `[x]` **Veille ciblée** (*Watch a direction*) : le survivant reste à son poste, regarde l'une des 8 directions et détecte les zombies jusqu'à `WATCH_CONE_RADIUS` (11 tuiles) dans un cône de ±`WATCH_CONE_HALF_ANGLE` (40°), en plus de sa vigilance normale (5 tuiles tout autour). Le cône est dessiné au sol en jaune.
  - `[x]` **Veille globale (360°)** (*Watch all around*) : rayon plus court (`WATCH_ALL_AROUND_RADIUS`, 7 tuiles), le guetteur tourne la tête toutes les 1,5 s. Cercle jaune au sol.
  - `[ ]` **Construction** : bâtir ou réparer des structures du camp (reportée en phase 5 avec le camp).
  - *Contrainte tactique* : un personnage en veille ne peut pas construire en même temps (nécessite au moins 2–3 survivants pour sécuriser un chantier).
  - Un guetteur riposte depuis son poste : au corps-à-corps il ne s'en éloigne pas de plus de `ANCHOR_LEASH` (3 tuiles) ; avec une arme à feu il tire depuis sa position.
- `[x]` **Ordres individuels** (`src/data/orders.ts`, `Survivor.setOrder`) : *No order* (préférences seules), *Follow the leader*, *Hold position* (poste marqué d'un carré jaune), *Watch a direction*, *Watch all around*, *Search the area* (fouille un à un les meubles non ouverts à moins de 10 tuiles du point d'ordre, puis repasse sans ordre), *Medic* (soigne en priorité les coéquipiers : amputation si lame, hémorragie si formé, soins si PV < 60 % et fournitures), *Take a lesson*. L'ordre est ancré là où il est donné. `[ ]` À venir : aller à un point précis, escorter.
- `[x]` **Mode auto** (`src/world/SurvivorBrain.ts`, décisions toutes les `BRAIN_DECISION_MS` = 250 ms) :
  - **Déplacements par pathfinding** : A* 8 directions sans couper les coins (`src/world/pathfinding.ts`), suivi par `PathFollower` (ligne droite quand rien ne gêne, sinon chemin recalculé au plus toutes les `PATH_REPATH_MS`). Les zombies qui chassent l'utilisent aussi (recherche plus courte).
  - **Détection** : un zombie est repéré s'il est dans le rayon de vigilance (5 tuiles, ou celui de la veille) **et** visible (ligne de vue du survivant ou vu par la troupe).
  - **Défense automatique : verrouillage de cible** : en combat, le survivant **cible le zombie le plus proche**, le poursuit par pathfinding et **ne le lâche plus** jusqu'à sa mort (ou s'il s'éloigne à plus de `TARGET_LOSE_RADIUS`, 12 tuiles). Dès qu'il meurt, il **passe au zombie le plus proche** dans `TARGET_CHAIN_RADIUS` (7 tuiles), et ainsi de suite ; sinon il reprend son ordre. Un marqueur rouge apparaît sous la cible.
  - **Choix d'arme automatique** : arme à feu chargée si autorisée et si le zombie est à plus de `FIREARM_MIN_DISTANCE` (le tireur s'approche jusqu'à avoir la ligne de vue), sinon la meilleure arme de mêlée pour ses caractéristiques (dégâts × compétence).
  - `[x]` **Protocole de survie** (attitude par défaut, `SurvivorBrain._followProtocol`), les règles de base des survivants des séries de zombies : **discrétion, fuite d'abord, tir en dernier recours**.
    - **Pas de combat sans danger grave** : les rôdeurs sont **évités**, même ceux qui chassent la troupe ; le suiveur continue de suivre en silence (comme le joueur qui les esquive). Il ne combat que si **un membre de la troupe est en danger grave** (lui compris) à moins de `PROTOCOL_RESCUE_RADIUS` = 8 tuiles : un zombie qui chasse à moins de `PROTOCOL_DANGER_RADIUS` = 1,5 tuile d'un membre, ou à moins de 3 tuiles d'un membre à terre, qui saigne ou sous `PROTOCOL_WEAK_HEALTH` = 35 % de PV. Il abat alors ce zombie (le plus proche de lui) **à l'arme de mêlée, en silence**, puis reprend sa route ; sans arme de mêlée, il ne s'en mêle que s'il est acculé.
    - **Un groupe** (`PROTOCOL_CROWD` = 3 zombies debout à moins de `PROTOCOL_CROWD_RADIUS` = 4 tuiles) : il **fuit** (vers le meneur si c'est à l'opposé de la menace). Il ne **tire** que s'il est **acculé** (un zombie du groupe à moins de 2 tuiles) et a une arme à feu chargée.
    - Contre des **humains hostiles**, l'arme à feu est permise.
    - Une cible donnée par le joueur (tâche *attaquer*) est toujours poursuivie, et le seuil de fuite reste prioritaire.
  - **Besoins** : mange quand il a faim, se soigne sous 50 % de PV, s'ampute lui-même si aucun *Medic* n'est disponible ou s'il reste moins de 20 s.
  - **Panique** : chaque seconde, si au moins 2 + `mentalHealth`/25 zombies sont à moins de 4 tuiles, chance de paniquer de (1 − `mentalHealth`/100) × 0,5, réduite jusqu'à moitié par le `leadership` du personnage incarné s'il est à moins de 8 tuiles. Paniqué, il crie et fuit pendant 4 s (vers l'incarné si c'est à l'opposé de la menace).
- `[x]` **Menu de planification** (`src/ui/Planner.ts`) : `Tab` / `Start` **met le jeu en pause** (temps, monde, brouillard et IA figés ; seuls le HUD et le menu vivent) ; `Tab`, `Escape` ou `B` reprennent. **Le jeu reste visible** : le menu est un panneau à gauche et la caméra se centre sur le membre édité dans la partie libre de l'écran. Navigation `Z`/`S` (ligne), `Q`/`D` ou clic (valeur), `W`/`X` ou clic sur un survivant dans le monde (membre). Pour chaque membre : **ordre**, direction de veille, **plan**, leçon, puis **préférences de mode auto** :
  - **comportement par défaut** sans ordre : suivre le personnage incarné, rester sur place, errer autour, **rentrer au camp** (erre à moins de `CAMP_RADIUS_TILES` = 5 tuiles du feu de camp) ou **patrouiller** (fait le tour des structures bâties, dans le sens des aiguilles d'une montre autour du feu) ; sans camp, ces deux comportements suivent le meneur ;
  - **attitude** : *protocole de survie* (défaut, cf. ci-dessous), *agressif* (attaque tout zombie repéré), *défensif* (attaque ceux qui approchent à moins de 3 tuiles, ou ceux qu'il repère en veille), *discret* (évite le combat et les armes à feu, recule) ;
  - **armes à feu** autorisées ou non (bruit) ;
  - **seuil de fuite** : jamais, 10 %, 25 % (défaut) ou 50 % des PV.
  Le menu affiche aussi le métier, les caractéristiques, les connaissances et les besoins du membre.
  - **Tout se fait à la souris** (`src/ui/Planner.ts`, boutons encadrés façon touches du HUD qui s'allument au survol, désactivés et grisés quand ils ne servent à rien) : **onglets des membres** (leur couleur, l'édité surligné), bouton `TAB RESUME ▶`, et sur chaque réglage des boutons `<` / `>` (cliquer la valeur avance aussi). Au clavier : `Z/S` choisit la ligne (réglages puis tâches), `Q/D` change le réglage, `W/X` change de membre, `Tab`/`Esc` reprend.
  - **Section TASKS** : compteur `n/8`, puis `‖ PAUSE` / `▶ RUN` (met la liste en pause ou la relance), `LOOP: ON/OFF` (répétition) et `× CLEAR ALL` (vide la liste et arrête le travail en cours). **Chaque tâche** est listée (`1. Attack target · now` en vert pour celle en cours) avec `↑` / `↓` pour la **réordonner** et `×` pour l'**annuler** ; au clavier, sur une tâche, `Q/D` la monte ou la descend et `E`/`Entrée` l'annule. Sans tâche, une ligne rappelle comment en ajouter.
- `[x]` **Liste de tâches de chaque membre** (`src/world/plan.ts`, `Survivor.plan`, jusqu'à `PLAN_MAX_ACTIONS` = 8 tâches par membre), en plus de l'ordre et des préférences. Pendant la pause, on clique dans le monde pour ajouter une tâche au membre édité :
  - un **zombie visible** ou un corps qui va se relever → *attaquer* : la cible est verrouillée et poursuivie par pathfinding jusqu'à sa mort, quelle que soit l'attitude et même loin de son poste ;
  - un **meuble** exploré → *fouiller* : il s'y rend et le fouille ;
  - un **sol** exploré et praticable → *aller là*.
  Recliquer une tâche dans le monde la retire ; dans le menu, chaque tâche a son bouton d'annulation (cf. section TASKS ci-dessus). Les tâches s'exécutent dans l'ordre et **passent avant l'ordre** ; une cible morte entre-temps est retirée. En chemin, le survivant se défend selon son attitude (en *agressif*, il élimine tous les rôdeurs qu'il croise) puis reprend sa liste. La liste finie, son ordre est réancré là où il s'arrête. Chaque liste est tracée dans le monde (ligne et repères numérotés à la couleur du membre, au-dessus du brouillard, cibles hors de vue masquées), en pause comme en jeu.
  - **Répétition** (bouton `LOOP`, préférence `repeatTasks`) : chaque tâche terminée repasse en fin de liste (les attaques exceptées), pour des rondes, des allers-retours ou des routines de collecte.
  - **Prise de contrôle** (ligne *If controlled*, préférence `onControl`) : quand le joueur dirige ce personnage (il bouge), sa liste est soit **mise en pause** (« Tasks paused », défaut), soit **annulée** (« Tasks cancelled »). Une liste en pause reprend quand le personnage repasse en mode auto (on en incarne un autre, ou mode auto de toute la troupe) ou quand on referme le planificateur. Tant qu'on ne touche pas aux déplacements, l'incarné exécute sa liste seul (pilote automatique).
  - `[ ]` Tâches à venir : actions de camp (construire, réparer, cultiver, produire, …, phase 5), interagir avec un baril, un PNJ (les véhicules s'utilisent avec `F`, cf. 3).
- `[x]` **Mode auto de toute la troupe** (`V` / `Select`, `Survival.troopAuto`) : plus personne n'est incarné, chacun suit sa liste de tâches, son ordre et ses préférences. Le **meneur** (suivi par les autres et par la caméra, et dont le `leadership` calme les paniques) est le premier membre qui a des tâches, sinon le premier capable d'agir. Utile pour laisser la troupe produire des ressources ou faire un trajet de A à B en éliminant les rôdeurs sans rester sur le clavier. `V` de nouveau, `W`/`X` ou un clic sur un survivant reprennent le contrôle (par défaut du dernier personnage incarné). Le HUD l'indique (« Troop in auto mode ») et la liste de la troupe montre l'état des tâches de chacun.

---

## 5. Zombies, Bruit & Combat

### 5.1 Propagation sonore & IA Zombie
- `[x]` **Actions & volume sonore** (`src/data/actions.ts`) :
  - `idle` (`0`), `walk` (`0.5`), `whisper` (`0.5`), `run` (`1`), `speak` (`1`), `build` (`2`), `scream` (`3`), `shot` (`10`), `explosion` (`20`).
  - Rayon sonore calculé : `soundVolume * SOUND_RADIUS_PER_VOLUME` (`48 * 5` px, `src/utils/constants.ts`).
- `[x]` **Détection & comportement zombie** (`src/world/Zombie.ts`) :
  - Rayon de détection de base `ZOMBIE_DETECTION_RADIUS` (`48 * 3` px), vitesse aléatoire `0.2`–`0.8`.
  - Les zombies « écoutent » toutes les `ZOMBIE_DECISION_INTERVAL_MS` (100 ms, décalé par zombie) ; le déplacement reste calculé à chaque frame.
  - Détecte le survivant le plus proche si `dist < survivor.soundRadius + ZOMBIE_DETECTION_RADIUS` et marche vers sa position.
  - **Bruit fort** (`Survival.makeNoise`, actions de volume ≥ `NOISE_WAVE_MIN_VOLUME` = 1 : combat `fight` 1, fouille `search` 1,5, construction `build` 2, cri `scream` 3, tir `shot` 10, explosion 20) : **tous les zombies dans le rayon** (`volume × SOUND_RADIUS_PER_VOLUME`) se dirigent vers la source. Un travail bruyant qui dure (fouille, construction) renvoie une onde toutes les `NOISE_REPEAT_MS` = 1,2 s.
  - **Le bruit se voit, sans envahir l'écran** : chaque bruit (`Effects.noiseWave`, au-dessus du brouillard) trace **un seul anneau fin en pointillés** qui tourne, s'ouvre en 350 ms jusqu'au rayon réel où il porte (volume × `SOUND_RADIUS_PER_VOLUME`) puis s'estompe (`NOISE_WAVE_MS` = 1,4 s), jaune ou rouge à partir du volume 5 (tirs). Les bruits émis à moins de 40 px d'une onde en cours la **relancent** au lieu d'en créer une nouvelle : une rafale ou un chantier ne fait qu'un anneau.
  - **Alerte** : un zombie visible qui prend une nouvelle cible affiche un **« ! » rouge** au-dessus de sa tête (`Effects.alert`, 4 max par 600 ms) avec un son d'alerte.
  - **Hordes spontanées** : un zombie qui **voit** (à moins de `HORDE_RADIUS` = 4 tuiles) ou **entend** un autre zombie marcher **d'un pas décidé** vers quelque chose (il a une cible) le suit jusqu'au même endroit ; ses suiveurs sont à leur tour suivis, et la horde grossit en chaîne. Des zombies qui **errent sans but s'ignorent** : aucune horde ne se forme. Il suffit donc qu'un seul zombie entende un bruit humain pour qu'une horde se forme autour de lui.
  - Visualiseurs debug (rayon sonore rouge des survivants, rayon de détection vert des zombies) dans `debugStage`, **masqués par défaut et affichés avec `F3`**.
- `[x]` **Afflux continu** (`src/world/difficulty.ts`) : 20 zombies au départ, puis un zombie apparaît juste hors champ à intervalle régulier tant que le plafond n'est pas atteint. Avec le temps survécu, le plafond monte (+15 par minute, max 200) et l'intervalle baisse (3 s → 0,4 s, −0,4 s par minute).
- `[x]` **Disparition** : un zombie sans cible à plus de 40 tuiles de la caméra disparaît (sans compter comme tué).
- `[x]` **Attaque zombie** : un zombie au contact (`ZOMBIE_ATTACK_RANGE`, ¾ de tuile) s'arrête et tente une morsure toutes les 1,5 s.
- `[x]` **Santé zombie** : 100 PV ; à 0 le cerveau est détruit et le zombie disparaît. Un zombie touché se dirige vers son agresseur.

### 5.2 Santé, Combat & Armes
- `[x]` **Catalogue d'armes** (`src/data/weapons.ts`) : types `melee`, `firearm`, `throwable` (pas encore utilisé).

  | Arme | Type | Dégâts | Portée | Cadence | Action (bruit) |
  |---|---|---|---|---|---|
  | Poings | melee | 10 | 40 px | 500 ms | `fight` (1) |
  | Couteau | melee | 35 | 48 px | 450 ms | `fight` (1) |
  | Batte de baseball | melee | 55 | 64 px | 800 ms | `fight` (1) |
  | Machette | melee, tranchante | 50 | 56 px | 600 ms | `fight` (1) |
  | Hache | melee, tranchante, 2 mains | 80 | 64 px | 1000 ms | `fight` (1) |
  | Pistolet | firearm | 100 | 480 px | 400 ms | `shot` (10) |

  Le couteau est tranchant, la batte se tient à deux mains. Les armes **tranchantes** permettent d'amputer ; les armes **à deux mains** sont inutilisables après la perte d'un bras. Le pistolet consomme l'objet `pistolAmmo`.

- `[x]` **Équipement de départ** (inventaire des presets, `items`) : Nick Grimes couteau, pistolet, 15 balles, 2 bandages, 1 conserve ; Charles Grimes couteau, 2 chips ; Larry Dixon batte, 1 conserve, 20 clous. Les armes utilisables sont celles de l'inventaire, plus les poings en dernier recours ; `R` / `Y` passe à la suivante.
- `[x]` **Combat** :
  - **Compétence d'arme** (`src/world/combat.ts`) : **chaque arme a son truc**, une moyenne pondérée des caractéristiques qu'elle sollicite (`skills` dans `weapons.ts`) :

    | Arme | Caractéristiques |
    |---|---|
    | Poings | combat rapproché 60 %, force 40 % |
    | Couteau | dextérité 60 %, combat rapproché 40 % |
    | Batte | force 50 %, combat rapproché 50 % |
    | Machette | dextérité 40 %, combat rapproché 40 %, force 20 % |
    | Hache | force 70 %, combat rapproché 30 % |
    | Pistolet | maniement des armes à feu 60 %, dextérité 40 % |

  - **Corps-à-corps** (maintenir `E` / `A`) : frappe la cible la plus proche dans un arc de 120° devant le survivant, sinon la plus proche à portée (le survivant se tourne vers elle). Chance de toucher de 55 % à 95 % et dégâts ×0,5 à ×1,5 selon la compétence (`MELEE_HIT_CHANCE_RANGE`, `MELEE_DAMAGE_FACTOR_RANGE`) ; un coup raté ne fait rien (« Missed »).
  - **Pas de tir dans le vide** : une arme à feu ne tire **que sur une cible**. Avec `E` / `A`, le survivant vise la meilleure cible visible à portée avec une ligne de tir dégagée (de préférence devant lui, sinon la plus proche) ; sans cible, rien ne part (« No target in sight ») et aucune balle n'est consommée. Une cible hors de portée (« Too far ») ou derrière un mur (« No line of fire ») est refusée.
  - **Cibles valides** (`AttackTarget`) : `[x]` zombies visibles, `[x]` corps de survivants qui vont se relever ; `[ ]` humains hostiles (phase 6), barils de pétrole, véhicules et autres objets destructibles (à venir).
  - **Arme à feu** (un tir par appui) : tir en ligne droite vers la cible ; **la balle traverse les corps** alignés (tolérance ½ tuile) jusqu'à `BULLET_MAX_PIERCE` = 4 corps ou au premier mur ; elle **traverse et brise les fenêtres** sur son chemin (« NO LINE OF FIRE » n'apparaît plus derrière une fenêtre). Chaque corps touché est une balle dans la tête avec `headshotChance` = 20 % + 40 % × compétence (tête qui explose, mort) ; sinon il encaisse les dégâts réduits de ×`BULLET_PIERCE_DAMAGE_FACTOR` = 0,65 par corps déjà traversé et une **plaie de sortie** gicle dans l'axe de la balle (`Effects.exitWound` : deux giclées et une flaque derrière lui). Chaque tir consomme une balle et laisse une trace visible. Le tir dévie au hasard de ± la dispersion de l'arme (14° pour le pistolet), réduite jusqu'à 10 % (`MIN_SPREAD_SHARE`) par la compétence : plus la cible est loin, plus ça compte. Le bruit (`shot`, volume 10) attire la horde.
  - **Tir à la souris** : cliquer une cible valide (à `CLICK_TARGET_RADIUS` près) l'attaque. Avec une arme de mêlée et la cible à portée, le survivant frappe ; sinon il dégaine son arme à feu chargée et tire sur elle. **Cliquer le sol ne fait rien.** Le curseur devient une croix de visée uniquement au survol d'une cible.
  - Les cibles valides sont les zombies et les corps de survivants à terre qui vont se relever (cf. destruction du cerveau).
- `[x]` **Points de vie** : 100 PV par survivant ; une morsure en retire 25.
- `[x]` **Chance de morsure** : à chaque attaque zombie, 50 % × (1 − 0,7 × `closeCombatSkill` / 100) ; 100 % sur un survivant évanoui. Mordu, un survivant qui peut agir **crie** (`scream`, volume 3).
- `[x]` **Mort** : la mort d'un membre du groupe est **définitive** (survivant couché, grisé).
- `[x]` **Tout le monde est infecté** : **tout humain qui meurt se relève en zombie**, quelle que soit la cause (morsure, balle, chute, faim, …), **sauf s'il meurt d'une blessure à la tête**.
- `[x]` **Morsures localisées** (répartition : tête 10 %, extrémité 45 %, ailleurs 45 %) : l'issue d'une morsure dépend de la zone touchée :
  - **Extrémité** (main, bras, pied, jambe) : le membre peut être **amputé** dans la **1 minute** pour stopper l'infection (cf. amputation ci-dessous).
  - **Tête** : **mort immédiate, sans zombification**.
  - **Ailleurs** (torse, cou, …), ou extrémité non amputée à temps : **zombification certaine (100 %)**.
- `[x]` **Zombification progressive** d'un survivant infecté (durées en **temps réel de jeu**, pause exclue) :
  1. **Infecté** : il **peut encore agir** normalement (ordres, combat, déplacement) pendant **3 minutes** de base.
  2. **Évanoui** : il s'évanouit et ne peut plus rien faire pendant **1 minute** de base.
  3. **Réveil en zombie** : il se relève en zombie, rejoint la horde et peut attaquer ses anciens compagnons.
  - Les durées dépendent du **`metabolism`** : elles sont multipliées par un facteur allant de **×0,75** (métabolisme 0, l'infection gagne vite) à **×1,5** (métabolisme 100, le corps résiste). Soit de 3 min à 6 min au total.
  - Un mort non infecté (balle, hémorragie, faim, …) suit directement l'étape 3 après **1 minute**.
  - Jusqu'au réveil, on peut l'en empêcher en **détruisant le cerveau** (`[x]` attaquer le corps : la tête explose, cf. Gore) ou en **se débarrassant du corps** (`[ ]` pas encore implémenté). Les cadavres non traités (cause quelconque hors tête) suivent la même règle.
- `[x]` **Amputation** (`C` / `RB` pendant la minute qui suit une morsure à une extrémité, avec une arme tranchante dans l'inventaire de l'opérateur ; règles pures dans `src/world/medical.ts`). L'opérateur est le survivant lui-même ou un coéquipier à portée (`C` près d'un blessé, ou l'ordre *Medic* en mode auto) : ce sont **ses** connaissances, **sa** lame et **ses** fournitures qui comptent. L'amputation retire toujours l'infection et coûte 20 PV. Le jet se découpe ainsi : les 3/4 inférieurs de la chance de réussite (`AMPUTATION_CLEAN_SHARE`) donnent une coupe nette, le dernier quart une **hémorragie lente** (mort en `SLOW_HEMORRHAGE_MS` = 8 min sans soins), l'échec une **hémorragie** (mort en `HEMORRHAGE_MS` = 3 min). Re-appuyer sur `C` tente de stopper l'hémorragie (`medicine` : sûr ; `firstAid` : 60 %, une seule tentative par blessure ; sans formation : impossible). Une jambe perdue ralentit (×`LOST_LEG_SPEED_FACTOR` = 0,6), un bras perdu interdit les armes à deux mains. Règles détaillées : possible dans **1 minute** (temps réel) suivant la morsure d'une extrémité. Son résultat dépend d'un **jet de dé** dont la chance de réussite dépend des **connaissances** de celui qui opère (cf. 4.1) :

  | Connaissance de l'opérateur | Chance de réussite |
  |---|---|
  | Aucune | 15 % |
  | `firstAid` (soldat, policier, pompier, …) | 60 % |
  | `medicine` (médecin, infirmier, …) | 85 % |

  Le jet donne un résultat sur un continuum : plus il est réussi, plus on se rapproche de la perte nette du membre ; plus il est raté, plus on se rapproche de l'hémorragie mortelle. Les jets moyens mélangent les deux (ex. hémorragie lente plus une fièvre).
  - **Côté échec** : le blessé **se vide de son sang ou s'infecte** et **meurt au bout de 3 minutes** (temps réel) si **aucun médecin qualifié** ne le soigne d'ici là (puis se relève en zombie, cf. règle générale).
  - **Médecin qualifié** : une personne ayant `medicine` stabilise le blessé à coup sûr si elle arrive à temps ; une personne ayant `firstAid` le stabilise avec **60 %** de chance (une seule tentative) ; sans ces connaissances, c'est impossible.
  - **Côté réussite** : **perte du membre, sans autre séquelle**.
  - **Entre les deux** : par exemple une hémorragie lente (délai plus long ou soins plus simples), une fièvre passagère, ou des malus temporaires en plus de la perte du membre.
  - La perte d'un membre est permanente et pénalise le survivant (ex. vitesse pour une jambe, armes à deux mains pour un bras).
- `[x]` **Indicateurs d'action (`_actionBubble`)** : bulle au-dessus des survivants (`action-bubble.png`) affichée seulement pendant les actions significatives (`fight`, `shot`, `scream`, … pas `idle`/`walk`). `[ ]` La connecter aux états de troupe.
- `[x]` **Retours visuels** : flash rouge sur un personnage touché ; survivant infecté teinté de vert, évanoui bleuté, mort gris.
- `[x]` **Corps & poses** (`Character.setGait` / `setPose`, lignes des planches générées) :
  - **Démarches** : `walk`, `walk-noarm` (bras amputé), `walk-noleg` (jambe amputée, béquille), `crawl` (rampe au sol). Un survivant **rampe** sous `CRAWL_HEALTH_RATIO` = 20 % de PV, à ×`CRAWL_SPEED_FACTOR` = 0,4.
  - **Poses au sol** : `lying` (évanoui), `agony` (animé, dans les `AGONY_BEFORE_RISE_MS` = 20 s qui précèdent le réveil en zombie, évanoui ou mort), `dead`, `dead-headless` (cerveau détruit).
  - **Zombies variés** (`rollZombieGait`) : `ZOMBIE_CRAWLER_CHANCE` = 8 % de rampants (×0,4), `ZOMBIE_NO_LEG_CHANCE` = 5 % sans jambe (×`ZOMBIE_NO_LEG_SPEED_FACTOR` = 0,7), `ZOMBIE_NO_ARM_CHANCE` = 10 % sans bras. Un survivant qui se relève garde ses membres perdus.
- `[x]` **Gore & effets** (`src/world/Effects.ts`, planche `public/assets/fx/gore.png/json` générée par `tools/sprites/fx.py`) :
  - Chaque coup fait gicler des particules de sang ; un zombie tué laisse un **cadavre** et une flaque au sol (`CORPSE_LIFETIME_MS` = 2 min puis fondu en `CORPSE_FADE_MS`, au plus `CORPSE_MAX` = 80).
  - **Tête qui explose** (animation 7 frames + cadavre sans tête) : toujours sur un tir mortel, à `GORE_MELEE_CHANCE` = 50 % sur un coup mortel d'arme à deux mains, et quand un coéquipier détruit le cerveau d'un corps à terre (`Hit.gore`).
  - **Flash de bouche** à chaque tir, texte flottant **MISS** sur un coup ou un tir raté.

---

## 6. Camp, Ressources & Survie

- `[x]` **Fouille** : les maisons contiennent des meubles fouillables dans les coins des pièces (à chaque étage), jamais devant une porte, un passage ou l'escalier (`CONTAINER_CHANCE`) : **frigos** (nourriture), **armoires** (soins, munitions, couteau, rarement un pistolet), **caisses** (matériaux, armes de mêlée, munitions). Leur contenu est tiré de la seed et de leur position (`src/world/loot.ts`), donc identique d'une partie à l'autre pour une même seed. `F` / `X` près d'un meuble (`INTERACT_RANGE`) lance une fouille de `SEARCH_DURATION_MS` = 2,5 s, bruyante (`search`, volume 1,5), interrompue si on bouge, attaque ou se fait mordre. Le meuble s'affiche ouvert ensuite ; ce qui ne rentre pas dans le sac y reste. Les meubles ouverts et leur contenu restant sont gardés par `Terrain` et sauvegardés (cf. 3).
- `[x]` **Inventaire** (`src/world/Inventory.ts`) : limité par le poids (`INVENTORY_MAX_WEIGHT` = 20 kg). Objets (`src/data/items.ts`) : armes, munitions de pistolet, conserves (+40), chips (+15), soda (+10), bandages (+20 PV), trousses de soin (+60 PV, moitié sans `firstAid`/`medicine`), planches, clous, ferraille (pour la construction de la phase 5).
- `[x]` **Sac commun** (`src/world/sharedBag.ts` + tests, `Survival.bagOf`, `Survivor.bag`) : les membres de la troupe **proches les uns des autres** (à moins de `SHARED_BAG_RADIUS` = 4 tuiles, de proche en proche) mettent leurs sacs en commun. Construire, réparer, fabriquer des clous, manger, se soigner ou soigner, amputer (lame), recharger une arme à feu, réparer ou ravitailler un véhicule puisent dans ce sac commun, d'abord dans le sac de celui qui agit puis chez les plus proches. Un membre qui **s'éloigne du groupe** n'a plus que son propre sac. Les armes en main, le poids et la fouille restent personnels. Le HUD affiche alors `BAG x3` avec le total des objets du groupe (le poids reste celui du survivant).
- `[x]` **Faim** : la satiété (0-100) baisse de `HUNGER_PER_MINUTE` = 8 points par minute, ×0,75 à ×1,25 selon `metabolism` (un métabolisme élevé résiste mieux à l'infection mais mange plus). « Hungry » sous `HUNGRY_THRESHOLD` = 30 ; à 0, le survivant perd `STARVATION_DAMAGE_PER_MINUTE` = 10 PV par minute et finit par mourir (puis se relever). `A` / `LB` mange l'aliment qui comble le mieux la faim sans gaspiller.
- `[x]` **Soins** : `C` / `RB` traite le problème le plus urgent : amputer, sinon stopper une hémorragie, sinon soigner les PV avec le meilleur objet médical disponible.
- `[x]` **Matériaux** : planches, clous et ferraille servent à construire et réparer (Larry part avec 4 planches et 20 clous). `[ ]` Soif, cuisine, chasse.
- `[x]` **Démolition et récupération** (`src/world/salvage.ts`, tâche `salvage`) : **tout ce qui est construit peut être démonté**, par le **menu clic droit** (`TAKE APART THE …` avec ce que ça rapporte, une option par membre de la troupe ; cliquer sur le haut d'un mur ou d'un arbre vise aussi la case du dessous). Le survivant va à côté, travaille sans bouger (bruit répété comme un chantier, `TAKING APART… x%` dans le HUD, se déplacer annule), puis la case est **vidée pour de bon** et les matériaux vont dans son sac (le surplus trop lourd est perdu) :
  - **Maisons** : un **mur** (9 s → 2 planches, 4 clous) ou une **fenêtre** (6 s → 1 planche, 1 ferraille) devient du plancher : on peut ouvrir une brèche, agrandir une pièce, réaménager une maison. Les murs voisins se raccordent à nouveau (autotiles redessinés).
  - **Meubles** (déjà fouillés, sinon « Search it first ») : armoire (2 planches, 3 clous), frigo (3 ferrailles, 1 pièce détachée), caisse (1 planche, 2 clous), plus ce qu'il restait dedans. **Arbres** et sapins : 3 planches (12 s). Les rochers ne se démontent pas.
  - **Structures du camp** : en la moitié du temps de construction ; un chantier pas encore construit rend tout ce qui a été payé, une structure construite rend `SALVAGE_REFUND` = 50 % de son coût, réduit selon ses PV.
  - Les cases démontées font partie de la sauvegarde (`GameSave.removed`, `Terrain.removedTiles`) et sont réappliquées aux chunks générés.
- `[x]` **Construction de camp** (`src/world/Camp.ts`, catalogue `src/data/structures.ts`) :
  - **Mode construction** : `B` (stick droit cliqué à la manette) ou `BUILD...` dans le menu clic droit. Une **barre** en bas de l'écran liste les structures avec leur icône et leur coût (vert si le meneur a les matériaux), cliquable ; `R` ou la molette fait défiler, clic droit / `Escape` / `B` quitte. Un **fantôme** de la structure suit la souris sur la grille, vert si la case est valable, rouge sinon (`Already taken`, `Blocked`, `Unexplored`, `One campfire per camp`, `Too far from the camp` au-delà de 3 × `CAMP_RADIUS_TILES` = 15 tuiles du feu de camp).
  - Cliquer pose un **chantier** (pointillés) et l'ajoute à la liste de tâches du meneur : le premier est commencé tout de suite, les suivants sont mis en file (tâche `build`, jamais répétée). Il va au chantier, **paie les matériaux une seule fois** (le chantier garde l'avancement : plusieurs membres peuvent s'y relayer), puis travaille (`build`, bruyant : une onde toutes les `NOISE_REPEAT_MS` = 1,2 s qui attire les zombies). Bouger annule le travail.
  - Structures :

    | Structure | Coût | PV | Durée | Bloque | Cache la vue | Requiert |
    |---|---|---|---|---|---|---|
    | Feu de camp (animé, centre du camp) | 1 planche | 60 | 4 s | non | non | — |
    | Barricade | 2 planches, 4 clous | 120 | 6 s | oui | non | — |
    | Mur de planches | 3 planches, 6 clous, 1 ferraille | 300 | 10 s | oui | oui | ingénierie ou mécanique |
    | Poste de guet | 6 planches, 10 clous, 2 ferraille | 200 | 16 s | oui | non | ingénierie ou mécanique |
    | Atelier | 4 planches, 6 clous, 2 ferraille | 150 | 10 s | oui | non | mécanique |

  - Ingénieurs et membres qui ont la connaissance requise construisent ×`BUILD_KNOWLEDGE_SPEED` = 1,5 plus vite. Une structure bâtie bloque le passage et les tirs (et la vue pour les murs) : elle compte dans le pathfinding des survivants ; les personnages sur la case sont poussés à côté.
  - **Zombies contre structures** : les zombies ne contournent pas le camp, ils foncent droit sur leur cible ; bloqués par une structure, ils la frappent (`ZOMBIE_STRUCTURE_DAMAGE` = 10 par coup, cadence d'attaque des zombies), éclats de bois, flash rouge et barre de PV. À 0 PV la structure est détruite.
  - **Réparation** : survoler une structure abîmée → `REPAIR` par membre (`REPAIR_COST` = 1 planche, `REPAIR_MS` = 3 s, rend tous les PV).
  - **Atelier** : survoler un atelier → `CRAFT 6 NAILS` (1 ferraille → `CRAFT_NAILS` = 6 clous en `CRAFT_MS` = 3 s, à portée).
  - **Poste de guet** : les survivants à moins de `WATCHTOWER_REACH` (1,6 tuile) voient `WATCHTOWER_VISION_BONUS_TILES` = 7 tuiles plus loin.
  - Bulles au survol d'un chantier : `BUILD 6S` (durée pour ce membre) ou le refus (`NEEDS ENGINEERING`, `NEEDS 2 PLANKS`).
  - Les structures et chantiers sont sauvegardés (cf. 3, persistance différentielle).

---

## 7. Contrôles, Scènes & Interface

### 7.1 Audio

- `[x]` **Moteur audio** (`src/audio/audio.ts`) : un `AudioContext` paresseux (débloqué au premier clic ou touche, suspendu quand l'onglet est caché), compresseur et volume maître, bus *musique*, *sfx*, *ambiance* et *voix* réglés par `music`/`musicVolume` et `sound`/`soundVolume`. Les sons du monde sont **spatialisés** autour de la caméra (volume et panoramique selon la distance, `HEARING_RANGE` = 26 tuiles).
- `[x]` **Thème du jeu tiré du FLP** : `tools/music/flp2ts.py` lit `tools/music/main.flp` (FL Studio) et écrit les notes dans `src/audio/theme.ts` (180 BPM, 24 mesures : arpège lead, basse, kick et charley). `src/audio/Music.ts` le **joue en synthèse** avec un séquenceur à anticipation calé sur l'horloge audio : **boucle parfaite**, et **évolutive** (octave scintillante, fills, caisse claire, silences tirés à chaque tour). Titre : intro filtrée de 6 mesures au premier tour. En jeu : **couches adaptatives** selon l'intensité (zombies proches et en chasse, bruit récent, blessés) : la basse entre au-delà de 0,3, la batterie au-delà de 0,5, le filtre s'ouvre, le lead s'étoffe.
- `[x]` **Ambiance** (`src/audio/Ambience.ts`) : vent en rafales, grillons, corbeaux, gémissements lointains (plus présents près des morts).
- `[x]` **Bruitages synthétisés** (`src/audio/sfx.ts`) : tir, clic à vide, élan, coup, tête qui éclate, grognements, morsure, cri, mort, verre brisé, choc, fouille, marteau, démontage, effondrement, manger, bandage, ramassage, interface (survol, clic, ouverture), alerte, portière, hennissement, sonnette, klaxon, crissement, crash et moteur (`EngineSound`).

### 7.2 Commandes, scènes & interface


- `[x]` **Direction artistique : pixel art arcade rétro.** Tout est rendu sans lissage (`TextureSource.defaultOptions.scaleMode = "nearest"`, `antialias: false`, `roundPixels`, `image-rendering: pixelated`).
  - **Planches de personnages maison** générées par `tools/sprites/generate.py` (Python/Pillow) dans `public/assets/sprites/` : grille 24×24 avec contour sombre et ombre portée, agrandie ×2 en cases de 48×48, 3 frames × 4 directions (bas, gauche, droite, haut). Survivants `nick`, `charles`, `larry` (champ `sprite` des presets), leur version zombifiée `<nom>-zombie` (utilisée quand un survivant se relève) et des civils zombies `zombie-office`, `zombie-worker`, `zombie-jogger` (tirés au hasard au spawn). Catalogue typé dans `src/data/sprites.ts`.
  - **Police bitmap pixel 5×7** contourée (`tools/sprites/font.py` → `public/assets/fonts/pixel.fnt/png`), chargée au démarrage de l'`App`, utilisée par tous les textes (`pixelText()` dans `src/ui/pixelFont.ts`, tailles en multiples entiers de 10). Minuscules affichées en capitales, façon arcade.
  - **Favicon** : tête de zombie pixel (`public/favicon.png` 32 px, `public/apple-touch-icon.png` 180 px), générée avec les planches.
- `[x]` **Écran titre (`TitleScreen`)** : scène procédurale en basse résolution (≈ `TITLE_PIXEL_HEIGHT` = 200 pixels virtuels de haut, agrandie d'un facteur entier) : ciel nocturne en dégradé tramé, étoiles, pleine lune, deux skylines en parallaxe dont les fenêtres s'allument/s'éteignent (`TITLE_WINDOW_FLICKER_MS`), rue où déambulent `TITLE_ZOMBIE_COUNT` zombies animés, scanlines CRT. Titre *THE WALK, INDEED* rouge sang avec ombre, menu arcade *CONTINUE 12:34* (si une sauvegarde existe, avec le temps de jeu) / *NEW GAME* / *SEED: RANDOM* (taper des chiffres `0-9` saisit la seed de la nouvelle partie, `Backspace` efface, valider la ligne la remet à *RANDOM* ; sinon `?seed=` dans l'URL ou une seed au hasard) / *MUSIC: ON/OFF* / *SOUND: ON/OFF* avec curseur `>` clignotant (`TITLE_BLINK_MS`), navigable au clavier (`Z`/`S`, `Enter`/`E`), à la manette (D-Pad/stick, A/X) et à la souris. Le menu est **compact** : centré entre le sous-titre et la ligne d'aide, en petite police (agrandi ×2 seulement s'il reste au plus 60 % de cette place pour 5 lignes, interligne `TITLE_MENU_LINE` = 11 px virtuels), même taille avec ou sans *CONTINUE* ; la ligne d'aide passe sur plusieurs lignes sur écran étroit. La musique du titre est jouée par le synthétiseur du jeu (cf. 7.1), réglages persistés dans `localStorage`. Mise en page refaite au redimensionnement.
- `[~]` **Paramètres** : `src/data/settings.ts` gère `music`, `musicVolume`, `sound` et `soundVolume` dans `localStorage`. `[ ]` Scène de paramètres à créer (le fichier vide a été retiré).
- `[x]` **Contrôles (`InputManager`)** :
  - Clavier AZERTY (`Z/Q/S/D` pour bouger, `E` attaquer, `R` changer d'arme, `F` fouiller, `A` manger, `C` soigner (un coéquipier blessé à portée en priorité, sinon soi-même), `W`/`X` personnage précédent/suivant, `V` mode auto de toute la troupe, `Espace` frein à main en véhicule, `Escape` Cancel, `Enter` Select, `Tab` planificateur). Un appui plus court qu'une frame est quand même pris en compte.
  - `B` mode construction (cf. 6), `R` / molette : structure suivante.
  - `M` (ou clic sur la minimap) ouvre/ferme la **grande carte** (`Esc` ou un clic la ferme aussi).
  - **Clic droit : menu d'actions** épinglé à l'endroit cliqué, qui **met le jeu en pause** tant qu'il est ouvert (comme le planificateur) : mêmes options que la bulle de survol du sujet (zombie, corps, meuble, coéquipier, chantier, atelier), ou sur le sol `GO 6M` par membre (tâche `move`) et `BUILD...`, plus `CLOSE`. Choisir une option ferme le menu et donne l'ordre ; `Escape`, clic gauche ailleurs ou `Tab` le ferment. En mode construction, le clic droit quitte le mode.
  - Souris : clic sur un zombie pour l'attaquer (cf. 5.2), clic sur un survivant pour l'incarner ; en pause, clic dans le monde pour planifier (cf. 4.2), clic sur un survivant pour éditer son plan, clic sur les valeurs du planificateur.
  - Manette XInput (stick gauche, D-Pad, A attaquer, Y changer d'arme, X fouiller, LB manger, RB soigner, LT/RT personnage précédent/suivant, Select mode auto de toute la troupe, B Cancel, Start planificateur).
  - `F3` : affiche/masque les visualiseurs de debug.
- `[x]` **HUD de survie** (`src/ui/SurvivalHud.ts`, police pixel ×2) dans le **style de l'écran titre** (`src/ui/palette.ts` : panneaux prune `0x120a22` cadrés de rouge titre `0xc0182a`, ombres `0x3a0610`, jaune actif `0xffd23c`, texte `0xb8aec8`, scanlines) :
  - en haut à gauche la **carte du survivant incarné** : portrait (tête de sa planche ×2), nom en rouge ombré, métier, icônes cœur et nourriture avec barres segmentées de PV (vert/jaune/rouge) et de satiété, icône et nom de l'arme avec munitions ; dessous ses états en rouge (morsure et compte à rebours, hémorragie, faim, membres perdus) ;
  - en haut à droite une bande **temps / kills / zombies / seed** avec icônes, puis une **carte par membre** (mini-portrait, liseré de sa couleur, ce qu'il fait, barre de PV ; cadre jaune pour l'incarné) ;
  - sous les cartes de la troupe, la **minimap** (`src/ui/Minimap.ts`) : ce que la troupe a exploré, un pixel par tuile (×3, 56 tuiles de côté) centré sur le meneur, couleurs par sol (routes, eau, herbe, forêt, plancher, murs violets, fenêtres ambrées, escaliers) et décors, assombri hors de vue, noir là où personne n'est allé. Repères : membres (leur couleur, l'incarné en vert), structures du camp (crème), véhicules explorés (gris), zombies en vue (rouge), inconnus en vue (jaune, rouge s'ils sont hostiles). Redessinée toutes les 250 ms. **Cliquer dessus ou `M`** ouvre la **grande carte** (150 tuiles de côté, ×4) au centre de l'écran, par-dessus le HUD et sur un fond assombri ; le jeu continue pendant ce temps.
  - en bas à droite le **sac** (ou le **sac commun** `BAG xN` quand des membres sont proches) : grille d'icônes 16 px ×2 avec quantités, arme en main surlignée, barre de poids ;
  - en bas une aide contextuelle encadrée avec curseur `>` clignotant (fouiller le meuble proche, progression), les **notifications** (bandeaux prune avec `>` et liseré rouge) et les contrôles en **touches dessinées** (keycaps).
  - Icônes 16 px générées par `tools/sprites/fx.py` (`public/assets/ui/icons.png/json`, frames `icons-<nom>`) : une par objet et arme, plus cœur, nourriture, horloge, crâne, zombie, morsure, sang, panique, tâches, pause, zzz, etc.
  - En pause, la carte, le sac et les contrôles s'effacent derrière le planificateur (même style : bandeau titre, cadre double, ligne active surlignée, accent de la couleur du membre).
- `[x]` **Au-dessus des têtes** (`src/ui/ActionPrompts.ts`) : barre de PV de chaque membre, icônes d'état (évanoui `zzz`, va se relever, morsure, hémorragie, panique, tâches en cours ou en pause, faim) ; barre de PV des zombies blessés visibles.
- `[x]` **Bulles d'actions contextuelles** (« fast to learn » : on voit tout de suite quoi faire et qui peut le faire), cadres dans le style du titre avec une flèche vers le sujet, une ligne par membre (pastille et nom dans sa couleur) :
  - **Toujours affichée au-dessus d'un membre infecté** (fenêtre d'amputation) ou **qui saigne** : titre `INFECTED! AMPUTATE 0:42` / `BLEEDING! 2:59`, puis pour chaque membre capable d'agir : `CUT 60%` (chance d'amputation selon *ses* connaissances), `STOP BLEEDING 60%`, ou grisé `NEEDS A BLADE` / `NO MEDICAL SKILL` / `FIRST AID FAILED`.
  - **Au survol** (grâce de `PROMPT_HOVER_GRACE_MS` = 400 ms, et tant que le pointeur est sur la bulle) : un **zombie** ou un **corps qui va se relever** → `ATTACK` / `DESTROY THE BRAIN` avec, par membre, l'arme utilisée (son arme à feu chargée si son arme en main est de mêlée) et la chance de toucher ; un **meuble** exploré non fouillé → `SEARCH THE …` avec la distance de chacun ; un **coéquipier** → `TAKE CONTROL`, `HEAL` (membres qui ont des fournitures), `EAT`.
  - **Cliquer une ligne donne l'ordre à ce membre** (`Survival.assignTask`) : l'incarné le fait tout de suite s'il est à portée ; sinon la tâche passe **en tête de sa liste** (`prioritizeAction`, liste relancée) et il y va seul. Nouvelle tâche `care` (aller jusqu'au patient puis soigner : amputer, stopper l'hémorragie ou soigner), retirée si le patient n'en a plus besoin ou meurt ; elle n'est jamais répétée.
- `[x]` **Quêtes de ressources** (`src/world/quests.ts` + tests, `src/ui/QuestLog.ts`) : quand le survivant incarné **tente une action impossible**, ce qui manque devient une **quête affichée sur le bord gauche de l'écran** (sous la carte du survivant). Actions concernées : construire / réparer une structure (connaissance + matériaux), fabriquer des clous (ferraille), amputer (une lame), stopper une hémorragie (premiers secours / médecine), soigner (fournitures), manger (nourriture), tirer sans munitions, réparer / ravitailler / conduire un véhicule (mécanique, pièces ou ferraille, jerrican, conduite).
  - Chaque quête liste ses besoins avec le **meilleur compte d'un sac commun** (`PLANKS 1/3`, cf. sac commun en 6) ou le membre qui a la connaissance, et sous chaque besoin manquant **où trouver la matière première** (démonter arbres / murs / meubles / frigos, atelier : 1 ferraille = 6 clous, épaves, fouiller caisses / armoires / frigos ; recruter le bon métier ou prendre une leçon). La nourriture et les munitions ne comptent que le sac commun de celui qui en manque.
  - **Étoile** à côté du titre (clic) : la quête est **gardée** (cadre jaune, sauvegardée) ; affiche `READY: <membre>` quand quelqu'un peut la faire. Les quêtes non étoilées disparaissent après `QUEST_TTL_MS` = 90 s ou dès que quelqu'un peut faire l'action (notification `Ready: …`) ; au plus `QUEST_MAX_UNSTARRED` = 3 non étoilées, `QUEST_MAX_SHOWN` = 4 affichées. Retenter la même action rafraîchit la quête au lieu d'en créer une autre.
  - Dans les bulles d'actions, **cliquer une ligne grisée** (`NEEDS SCRAP`, `NEEDS 3 PLANKS`, `NEEDS A BLADE`, `NO MEDICAL SKILL`…) ouvre aussi la quête correspondante.
- `[x]` **Délégation** (`src/ui/Delegation.ts`, `Survival.requestHelp`) : quand l'incarné ne peut pas faire une action **qu'un autre membre peut faire** (il a la connaissance et tout dans son sac commun), le **jeu se met en pause** et une fenêtre demande à qui donner l'ordre : `<MEMBRE>: DO IT (12 M)` pour chaque membre capable (du plus proche au plus loin), `TRACK AS A QUEST`, `CANCEL` (`Z`/`S`, `Entrée`/`E` ou clic ; `Échap` annule). L'ordre passe par `assignTask` (en tête de sa liste). Après fermeture, la même demande ne rouvre pas la fenêtre pendant `DELEGATION_COOLDOWN_MS` = 4 s (elle devient une quête). Nouvelle tâche `vehicle` : le membre va jusqu'au véhicule puis l'utilise (réparer, ravitailler) ; pour **conduire**, il prend le volant, **devient l'incarné** et les membres proches montent avec lui.
- `[ ]` **Améliorations contrôles & HUD** : support QWERTY/flèches, bindings configurables.

---

## 8. Fin de partie & voies de victoire

### 8.1 Défaite
- `[x]` La partie est perdue à la **mort du dernier survivant** du groupe (un survivant évanoui compte encore comme vivant). Écran *Game Over* : temps survécu et zombies tués, retour à l'écran titre par bouton ou `Enter`.

### 8.2 Principe des victoires
- Une victoire est un **accomplissement** : elle est annoncée et enregistrée, mais **la partie continue**.
- Les voies **ne s'excluent pas** et leurs **compteurs se cumulent** (ex. des adeptes religieux comptent aussi comme habitants de la Cité).
- Le jeu suit la progression de chaque voie sur un écran dédié.

### 8.3 Voies de victoire

- `[ ]` **Voie diplomatique — la Cité** : faire grandir sa communauté jusqu'à une **ville de 1 000 habitants** :
  - bien sécurisée contre les zombies ;
  - **autosuffisante** (nourriture, eau, soins, matériaux) ;
  - **sans tension interne** risquant de la déchirer, grâce à **une loi** et **des agents pour la faire respecter**.
- `[ ]` **Voie criminelle — la méthode Negan** : infiltrer, voler, tuer et piller les communautés jusqu'à bâtir une organisation criminelle qui fait la loi dans les **zones dangereuses** (non protégées des zombies : plaines, villes fantômes, ruines, souterrains, …). Victoire dès que l'une de ces conditions est remplie :
  - **10 camps ennemis** décimés, pillés ou accaparés ;
  - **1 000 personnes** tuées ou recrutées ;
  - **100 escouades croisées** (groupes itinérants rencontrés dans le monde) tuées ou recrutées.
- `[ ]` **Voie commerciale — le Réseau marchand** : devenir le fournisseur dont toute la région a besoin.
  - **Troc** : échanger ses ressources avec les autres communautés.
  - **Boutiques** : installer une boutique dans une autre communauté, tenue par un membre de son groupe, qui y achète et vend en continu.
  - **Caravanes** : groupes escortés qui transportent les marchandises entre son camp et ses boutiques ; cibles privilégiées des pillards.
  - **Monnaie** : quand assez d'échanges passent par le joueur, un objet de son choix (ex. munitions) devient la monnaie acceptée partout.
  - Victoire : **10 boutiques** dans 10 communautés différentes et **1 000 échanges** réalisés.
- `[ ]` **Voie religieuse** : rassembler des adeptes **sans faire couler le sang**, puis faire couler le sang des autres religions, croyances et athéismes. Victoire à **1 000 adeptes ou sacrifices au total**.
- `[ ]` **Voie scientifique** : mettre au point un **virus anti-zombie** au terme d'une très longue chaîne de recherche (de l'ordre d'**un millier d'étapes** : collecte d'échantillons, équipement de laboratoire, chercheurs, expérimentations).

- `[ ]` **Voie de la reconquête** : nettoyer et sécuriser des régions entières face aux zombies (aucun zombie, périmètre fortifié, garnison). Victoire avec **10 régions reconquises**. Variante militaire de la voie diplomatique, tournée contre les zombies plutôt que vers la cohésion sociale.
- `[ ]` **Voie de la fédération** : unir des communautés indépendantes dans une **alliance** (pactes, conseil, défense commune) sans les absorber. Victoire quand **10 communautés** ont signé le pacte et le respectent pendant une durée donnée.
- `[ ]` **Voie de l'exode** : découvrir un refuge hors de la zone infectée (île, base isolée), remettre en état un moyen d'y aller (bateau, avion, train) et y conduire **100 survivants**.
- `[ ]` **Voie de la reconstruction** : remettre en marche les infrastructures (centrale électrique, station d'eau, émetteur radio) et relier **10 communautés** par un réseau radio.
- `[ ]` **Voie du loup solitaire** (défi) : survivre **100 jours** sans jamais avoir plus d'un membre dans son groupe.

### 8.4 Évolution de la menace
- `[ ]` En début de partie, la menace principale vient des **zombies**. Plus le joueur est **entouré d'humains ou populaire**, plus ce sont **les humains** qui deviennent dangereux (factions rivales plus grosses et organisées, raids, infiltrations, chefs ennemis), tandis que les zombies deviennent un problème maîtrisable.
- `[ ]` **Notoriété** : une jauge qui pilote cette bascule. Elle monte avec :
  - le **nombre d'humains connus** (rencontrés, recrutés, avec qui on a échangé) ;
  - la **renommée de la communauté** (taille, rayonnement, commerce, actes marquants) ;
  - les **rencontres avec d'autres groupes** humains (escouades, camps).
- `[ ]` La notoriété **peut redescendre** : rester discret longtemps (pas de contact, pas de bruit), déménager loin de ses anciens voisins, ou faire disparaître les témoins (cohérent avec la voie criminelle).

### 8.5 Systèmes requis par les voies de victoire
- **Population & communautés** : habitants, besoins, moral et **tension interne**.
- **Lois & maintien de l'ordre** : lois votées ou imposées, agents chargés de les faire respecter.
- **Factions & réputation** : camps ennemis, escouades itinérantes, relations et réputation (pacifique, crainte, foi, …).
- **Zones** : distinction entre zones protégées et **zones dangereuses**, contrôle territorial.
- **Économie** : valeur des ressources, troc, boutiques, caravanes, monnaie.
- **Croyances** : adeptes, conversion, conflits religieux.
- **Recherche** : arbre de recherche long (voie scientifique) et laboratoire.
- **Suivi des victoires** : écran de progression de chaque voie.
