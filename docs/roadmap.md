# The Walk, Indeed — Plan de développement

> Plan dérivé de [`game-design.md`](./game-design.md) (GDD) et de l'état actuel de `src/`.
> Chaque phase se termine par une version **jouable** et par la mise à jour des cases `[x]`/`[~]`/`[ ]` du GDD.
> L'ordre suit une logique de dépendances : on ne construit pas un camp avant d'avoir un monde, ni une troupe avant d'avoir un combat.

---

## Vue d'ensemble

| Phase | Objectif | Sections GDD | Résultat jouable |
|---|---|---|---|
| 0 ✅ | Assainir les fondations | — (dette technique) | Même jeu, stable et performant |
| 1 | Boucle de survie minimale | 4.1, 5.1, 5.2, 7, 8.1 | Survivre le plus longtemps possible face à un afflux de zombies |
| 2 | Monde procédural par seed | 3 | Explorer un monde infini et déterministe |
| 3 | Ressources, inventaire & HUD | 6, 7 | Fouiller, ramasser, se soigner, s'équiper |
| 4 | Troupe & ordres tactiques | 4.1, 4.2 | Incarner un survivant, donner des ordres aux autres en pause |
| 5 | Camp & persistance | 3, 6 | Construire un camp et retrouver sa partie |
| 6 | Rencontres & diplomatie | 4.2 | Recruter, négocier ou attaquer des survivants |
| 7 | Événements, contenu & finitions | 3, 5.2, 7 | Version « contenu complet » |
| 8 | Communautés, factions & zones | 8.4 | Un monde peuplé de groupes avec lesquels interagir à grande échelle |
| 9 | Voies de victoire | 8.2, 8.3 | Gagner la partie par plusieurs chemins |

---

## Phase 0 — Fondations techniques ✅

- [x] Dépendances à jour (PixiJS 8.23, pixi-filters 6.1, @pixi/sound 6.0.3, Vite 8, TypeScript 7) ; ESLint + Prettier remplacés par **Biome**.
- [x] **Texture partagée détruite** : plus aucun `destroy(true)` sur des ressources issues d'`Assets.load()`.
- [x] **Allocation par frame** : un seul `OutlineFilter` partagé, appliqué au changement de sélection ; vecteurs et tableaux réutilisés.
- [x] **Culling viewport** : boucles `requestAnimationFrame` par entité supprimées au profit du `CullerPlugin` de Pixi (`cullable: true`).
- [x] **Delta time** : déplacements multipliés par `ticker.deltaTime`, timers en `ticker.deltaMS`.
- [x] **IA zombie** : grille spatiale (`SpatialGrid`) + écoute cadencée à 100 ms (décalée par zombie).
- [x] **Coordonnées monde** : `Camera` (position monde + rectangle visible), zombies générés autour de la caméra.
- [x] **Debug** : visualiseurs dans `debugStage`, basculés avec `F3`.
- [x] Constantes magiques regroupées dans `src/utils/constants.ts`.
- [x] Consolidation : arborescence `core/`, `scenes/`, `world/`, `ui/`, `data/`, `utils/` ; fichiers vides et classes inutiles (`NPC`, `ContainerEntity`, composant `Sprite`) retirés ; scènes recréées à chaque changement ; noms de frames des spritesheets préfixés pour éviter les collisions de cache.
- [x] Bonus : le premier survivant (Nick Grimes) est sélectionné au démarrage ; cliquer un survivant désélectionne les autres.

## Phase 1 — Boucle de survie minimale (*vertical slice*)

But : une partie qui commence, a un enjeu et se termine.

1. **Caméra** (GDD 4.1)
   - Caméra qui suit le survivant sélectionné avec lissage (lerp) au lieu de la moyenne brute de tous les survivants.
2. **Points de vie & mort** (GDD 5.2)
   - `health`/`maxHealth` sur `Character`, événements `damage` et `death`.
   - Morsure zombie au contact (cooldown), dégâts modulés par `closeCombatSkill`.
3. **Combat de base** (GDD 5.2)
   - Attaque au corps-à-corps sur `GameAction.Action` (`E` / `A` manette) dans la direction regardée.
   - Remplir `weaponTypes.ts` (`melee`, `firearm`, `throwable`) et `weapons.ts` (ex. couteau, batte, pistolet) : dégâts, portée, cadence, `ActionName` émise (`shot` → volume 10).
   - Un tir émet du bruit via le système d'actions existant → attire la horde (mécanique centrale du GDD).
4. **Afflux continu** (GDD 5.1)
   - Remplacer le batch de 100 zombies par un *spawner* : spawn hors champ autour de la caméra, plafond de zombies actifs, difficulté croissante avec le temps.
   - Despawn des zombies très éloignés.
5. **Bulle d'action** (GDD 5.2) : n'afficher `_actionBubble` que pour les actions significatives (pas `idle`/`walk`).
6. **Morsures & zombification** (GDD 5.2) : zone de morsure (extrémité, tête, autre). Tête = mort sans zombification. Sinon, infection en trois étapes : infecté (peut agir) → évanoui → réveil en `Zombie` à sa position, sauf si le cerveau est détruit ou le corps éliminé. Toute mort hors blessure à la tête mène aussi au réveil en zombie. Durées en temps réel (3 min + 1 min de base, modulées par `metabolism`). L'amputation des extrémités (1 min pour agir, jet de dé selon la formation médicale, hémorragie mortelle en 3 min) arrive en phase 3 avec les outils et les connaissances des personnages.
7. **Fin de partie** (GDD 8.1) : *Game Over* à la mort du **dernier survivant** (temps survécu, zombies tués) → retour à l'écran titre.

**Définition de terminé** : on lance une partie, on se bat, le bruit attire les zombies, on finit par mourir et on voit son score.

---

## Phase 2 — Monde procédural par seed

1. **Chunks** (GDD 3) : découpage du monde en chunks (ex. 16×16 tuiles de 48 px), chargés/déchargés autour de la caméra.
2. **Génération déterministe** : PRNG seedé (`src/utils/random.ts` → ajouter un générateur type *mulberry32*) + bruit (simplex/value noise) pour biomes : herbe, terre, eau, forêt, routes.
3. **Rendu des couches** : `floorStage` (sol), décors dans `characterStage` (triés en `zIndex` avec les personnages), `skyStage` (oiseaux, fumée — cosmétique).
4. **Collisions** : tuiles bloquantes (eau, murs, arbres) pour joueurs et zombies ; glissement le long des obstacles.
5. **Structures** : routes et bâtiments placés par règles déterministes (préparation de la fouille en phase 3).
6. **Assets** : tileset sol/décor à produire ou sourcer (ton sombre, cohérent avec `human.png`/`zombie.png`).

**Définition de terminé** : même seed → même monde ; on peut marcher indéfiniment sans chute de performance.

---

## Phase 3 — Ressources, inventaire & HUD

1. **Conteneurs fouillables** dans les bâtiments générés (loot déterministe par seed + position).
2. **Inventaire** par survivant (slots / poids), ramassage, équipement d'arme.
3. **Ressources** (GDD 6) : nourriture (faim liée à `metabolism`), soins (possibles selon les connaissances `firstAid` / `medicine`), matériaux de construction.
4. **Bruit de fouille** : fouiller émet un son (nouvelle action ou réutilisation de `build`).
5. **HUD** (GDD 7) : barre de vie, faim, arme équipée, munitions, mini-liste de la troupe.

**Définition de terminé** : explorer est récompensé ; on peut mourir de faim ou survivre grâce aux soins.

---

## Phase 4 — Troupe & ordres tactiques

1. **Personnage incarné** (GDD 4.1) : un seul `Survivor` contrôlé à la fois ; changement de personnage incarné (clic, gâchettes manette).
2. **Mode auto** : les autres membres exécutent leur ordre, sinon appliquent leurs **préférences de mode auto** (suivre, rester, rentrer au camp, patrouiller ; attitude ; armes à feu ; seuil de fuite). Pathfinding sur la grille de tuiles (A* sur chunks chargés).
3. **États exclusifs** (GDD 4.2) — machine à états par survivant :
   - *Veille ciblée* (cône orienté, détection accrue dans le cône, riposte auto).
   - *Veille globale 360°* (rayon plus court).
   - *Construction* (incompatible avec la veille).
4. **Menu de planification** (GDD 4.2) : son ouverture (`Tab` / `Start`) **met le jeu en pause** ; on y configure chaque membre (ordre + préférences de mode auto), puis on reprend. Nécessite une pause propre de la simulation (ticker du monde arrêté, UI toujours active).
5. **Influence des caractéristiques** : `leadership` (moral/obéissance), `mentalHealth` (panique), connaissances `mechanics`/`engineering` (constructions et réparations possibles).
6. **Enseignement** (GDD 4.1) : lancer une leçon depuis le planificateur ; l'élève en mode auto suit son professeur pendant 10 minutes.

**Définition de terminé** : avec 3 survivants, on ouvre le menu (pause), on poste 2 membres en veille, on reprend et on incarne le 3ᵉ pendant que les autres agissent seuls.

---

## Phase 5 — Camp & persistance différentielle

1. **Construction** (GDD 6) : barricades, murs, poste de guet, atelier ; mode placement sur grille, coût en matériaux, durée liée à l'état *Construction*.
2. **Interaction zombies ↔ structures** : les zombies attaquent les barricades ; réparation.
3. **Sauvegarde** (GDD 3) : seed + diff du monde (structures posées, conteneurs vidés, objets au sol) + état de la troupe (stats, inventaires, positions), sérialisés en JSON dans `localStorage` (puis IndexedDB si trop volumineux).
4. **Écran titre** : *Continuer* / *Nouvelle partie* (choix ou saisie de seed).

**Définition de terminé** : on quitte, on revient, le camp et la troupe sont intacts et le monde est identique.

---

## Phase 6 — Rencontres, dialogue & diplomatie

1. **PNJ survivants** dans le monde (`NPC.ts` à étoffer) : presets parodiques + PNJ générés (stats aléatoires seedées).
2. **Système de dialogue** : boîtes de dialogue, questions emblématiques (*« Combien de zombies as-tu tués ? Combien d'humains ? Pourquoi ? »*), réponses influencées par `diplomacy`, `charisma`, `socialEngineering`.
3. **Issues** : recruter (rejoint la troupe), négocier (échange de ressources), attaquer (récupérer l'équipement, impact sur `mentalHealth`).
4. **PNJ hostiles** : groupes de pillards qui attaquent le camp.

**Définition de terminé** : la troupe peut grandir ou perdre des membres selon les choix du joueur.

---

## Phase 7 — Événements, contenu & finitions

- **Événements aléatoires** (GDD 3) : largage de matériel, horde massive, survivant blessé, incendie.
- **Armes avancées** : munitions, rechargement, silencieux (réduit `soundVolume`), armes de jet (diversion sonore).
- **Scène `Settings`** (GDD 7) : volume musique, layout AZERTY/QWERTY/flèches, remapping des touches.
- **Audio** : effets sonores (pas, tirs, grognements) spatialisés selon la distance.
- **Cycle jour/nuit** (optionnel, à valider) : vision réduite la nuit, zombies plus actifs.

---

## Phase 8 — Communautés, factions & zones

Socle commun à toutes les voies de victoire (GDD 8.4) :

1. **Communautés** : population, besoins (nourriture, eau, soins), moral et **tension interne** ; la troupe devient le noyau d'une communauté.
2. **Lois & ordre** : définir des lois, désigner des agents, conséquences sur la tension.
3. **Factions** : camps ennemis et **escouades itinérantes** générés par seed, avec relations et réputation.
4. **Zones** : zones protégées vs **zones dangereuses** (plaines, villes fantômes, ruines, souterrains) et contrôle territorial.
5. **Évolution de la menace** (GDD 8.4) : jauge de **notoriété** (humains connus, renommée de la communauté, groupes croisés) ; plus elle monte, plus les factions humaines grossissent et s'organisent jusqu'à devenir la menace principale.
6. **Simulation hors champ** : les communautés lointaines évoluent de façon simplifiée (sans simuler chaque personnage) pour tenir l'échelle de 1 000 habitants.

**Définition de terminé** : le monde contient plusieurs communautés vivantes ; on peut en fonder, en rejoindre, en piller.

---

## Phase 9 — Voies de victoire

À livrer une par une, chacune avec ses compteurs (cumulables entre voies) et un écran de progression. Une victoire est un accomplissement : **la partie continue**.

1. **Diplomatique** (la Cité) : 1 000 habitants, sécurité, autosuffisance, tension maîtrisée par la loi.
2. **Criminelle** (méthode Negan) : 10 camps, 1 000 personnes ou 100 escouades.
3. **Religieuse** : adeptes, conversion pacifique puis conflits ; 1 000 adeptes ou sacrifices.
4. **Scientifique** : arbre de recherche du virus anti-zombie (~1 000 étapes), laboratoire, échantillons.
5. **Commerciale** (Réseau marchand) : troc, boutiques, caravanes, monnaie ; 10 boutiques et 1 000 échanges.
6. **Reconquête**, **fédération**, **exode**, **reconstruction**, **loup solitaire**.

**Définition de terminé** : chaque voie déclenche une annonce de victoire et la partie continue.

---

## Décisions de game design

Validées et reportées dans `game-design.md` :

1. **Défaite** : à la mort du **dernier survivant** (GDD 8.1).
2. **Mort** : **définitive**. Tout humain mort se relève en zombie, sauf blessure à la tête. Morsure : extrémité amputable dans la minute (jet de dé : 15 % sans formation, 60 % premiers secours, 85 % professionnel de santé ; de la mort en 3 minutes sans médecin qualifié à la simple perte du membre), tête = mort sans zombification, ailleurs = zombification certaine. Un infecté peut agir, puis s'évanouit, puis se réveille en zombie ; détruire le cerveau ou le corps l'en empêche (GDD 5.2).
3. **Contrôle** : un seul personnage incarné à la fois ; les autres en **mode auto**, selon leur ordre et leurs préférences configurées dans le planificateur (GDD 4.1, 4.2).
4. **Temps** : temps réel, avec un **menu de planification qui met le jeu en pause** (GDD 4.2).
5. **Objectif** : dix voies de victoire, toutes retenues ; les victoires sont des accomplissements, la partie continue et les compteurs se cumulent (GDD 8.2, 8.3).
6. **Menace** : les zombies d'abord, puis les humains à mesure que la **notoriété** du joueur grandit ; elle peut redescendre (GDD 8.4).
8. **Temps** : toutes les durées de survie sont en **temps réel de jeu**, pause exclue (GDD 5.2).
9. **Connaissances** : `firstAid`, `medicine`, `mechanics`, `engineering` sont des **connaissances sans niveau**, données par le **métier d'avant** et **transmissibles** (besoin personnel + professeur qui la possède + 3 apprentissages maximum + 10 minutes à suivre le professeur). Les 7 autres caractéristiques restent chiffrées et n'évoluent pas (GDD 4.1). Implémenté dans `src/data/knowledges.ts`, `src/data/backgrounds.ts` et `src/world/Knowledges.ts`.
7. **Voie commerciale** : le Réseau marchand (troc, boutiques, caravanes, monnaie) est validé (GDD 8.3).

### Nouvelles questions ouvertes

1. **Liste des connaissances** : faut-il en ajouter (ex. chasse/pistage, cuisine, agriculture, électricité, armurerie, conduite, crochetage) et de nouveaux métiers d'avant pour les porter ?
2. **Besoin personnel** : qu'est-ce qui le déclenche ? Proposition : un ordre ou un rôle qui exige la connaissance (ex. assigné à l'infirmerie → besoin de `medicine`), ou un événement vécu (ex. avoir vu un proche mourir faute de soins → besoin de `firstAid`).
