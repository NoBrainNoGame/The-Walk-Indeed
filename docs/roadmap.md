# The Walk, Indeed — Plan de développement

> Plan dérivé de [`game-design.md`](./game-design.md) (GDD) et de l'état actuel de `src/`.
> Chaque phase se termine par une version **jouable** et par la mise à jour des cases `[x]`/`[~]`/`[ ]` du GDD.
> L'ordre suit une logique de dépendances : on ne construit pas un camp avant d'avoir un monde, ni une troupe avant d'avoir un combat.

---

## Vue d'ensemble

| Phase | Objectif | Sections GDD | Résultat jouable |
|---|---|---|---|
| 0 ✅ | Assainir les fondations | — (dette technique) | Même jeu, stable et performant |
| 1 ✅ | Boucle de survie minimale | 4.1, 5.1, 5.2, 7, 8.1 | Survivre le plus longtemps possible face à un afflux de zombies |
| 2 ✅ | Monde procédural par seed | 3 | Explorer un monde infini et déterministe |
| 3 ✅ | Ressources, inventaire & HUD | 6, 7 | Fouiller, ramasser, se soigner, s'équiper |
| 4 ✅ | Troupe & ordres tactiques | 4.1, 4.2 | Incarner un survivant, donner des ordres aux autres en pause |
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

## Phase 1 — Boucle de survie minimale (*vertical slice*) ✅

- [x] **Caméra** : suit le survivant sélectionné avec lissage.
- [x] **Points de vie** sur tous les personnages ; morsures zombies au contact, chance réduite par `closeCombatSkill`.
- [x] **Combat** : corps-à-corps avec aide à la visée, arme à feu semi-automatique avec munitions et trace de tir, changement d'arme ; catalogue `src/data/weapons.ts` (poings, couteau, batte, pistolet).
- [x] **Le bruit du combat attire la horde** (`fight` volume 1, `shot` volume 10, `scream` quand on est mordu).
- [x] **Afflux continu** de zombies hors champ, plafond et cadence croissants avec le temps, disparition des zombies lointains.
- [x] **Bulle d'action** réservée aux actions significatives.
- [x] **Morsures & zombification** : zone de morsure, mort sans retour si la tête est touchée, infection (agit → évanoui → réveil en zombie) modulée par `metabolism`, toute autre mort mène au réveil après 1 minute, destruction du cerveau d'un corps à terre en le frappant.
- [x] **Game Over** à la mort du dernier survivant, temps survécu et zombies tués, retour au titre.
- [x] HUD minimal et tests unitaires (`infection.test.ts`, `difficulty.test.ts`).

**Reste pour plus tard** : amputation (phase 3), se débarrasser d'un corps (phase 3), équilibrage fin des valeurs (toutes dans `src/utils/constants.ts` et `src/data/weapons.ts`).

---

## Phase 2 — Monde procédural par seed ✅

- [x] **Chunks** de 16×16 tuiles de 48 px, affichés/retirés autour de la caméra (budget de chargement par frame), données oubliées au loin et régénérées à l'identique (`src/world/Terrain.ts`).
- [x] **Génération déterministe** : `mulberry32` + `hash2d` (`src/utils/random.ts`), bruit de valeur fractal (`src/world/noise.ts`) ; biomes prairie, forêt, terre, lacs bordés de sable (`src/world/generation.ts`, ~0,2 ms par chunk).
- [x] **Rendu des couches** : sol dans `floorStage`, arbres et rochers dans `characterStage` triés avec les personnages.
- [x] **Collisions** : eau, murs, arbres et rochers bloquants pour tous, glissement le long des obstacles, tirs arrêtés par les obstacles, apparitions sur cases libres (`src/world/collision.ts`).
- [x] **Structures** : grille de routes à trous (carrefour garanti au départ, ponts), quartiers de maisons fermées avec une porte.
- [x] **Assets** : tileset pixel art généré par `tools/sprites/tiles.py` (eau animée).
- [x] Graine aléatoire affichée dans le HUD, rejouable via `?seed=…` ; tests `generation.test.ts` et `collision.test.ts`.

**Reste pour plus tard** : `skyStage` cosmétique (oiseaux, fumée) en phase 7 ; contenu des bâtiments en phase 3 ; pathfinding des zombies autour des obstacles en phase 4 (A*) ; saisie de la seed à l'écran titre en phase 5.

---

## Phase 3 — Ressources, inventaire & HUD ✅

- [x] **Meubles fouillables** dans les maisons générées (frigos, armoires, caisses), contenu déterministe par seed + position (`src/world/loot.ts`), état ouvert/contenu restant gardé par `Terrain`.
- [x] **Inventaire** au poids (`src/world/Inventory.ts`, catalogue `src/data/items.ts`), armes tirées de l'inventaire, munitions consommées, nouvelles armes (machette, hache).
- [x] **Ressources** : faim liée à `metabolism` et mort de faim, nourriture, bandages et trousses de soin (efficaces à moitié sans formation), matériaux ramassés pour la phase 5.
- [x] **Amputation** et **hémorragies** (`src/world/medical.ts`) selon les connaissances `firstAid` / `medicine`, perte de membre (vitesse, armes à deux mains).
- [x] **Bruit de fouille** (`search`, volume 1,5).
- [x] **HUD** : barres de PV et de satiété, arme et munitions, états médicaux, liste de la troupe, sac, aide contextuelle, notifications.
- [x] Tests `Inventory.test.ts`, `medical.test.ts` (règles médicales et butin), conteneurs dans `generation.test.ts`.

- [x] **Ligne de vue & mémoire** (demande ajoutée) : brouillard de guerre bloqué par les murs et les arbres, terrain mémorisé assombri, personnages puis meubles hors de vue qui s'estompent (`src/world/vision.ts`, `src/world/FogOfWar.ts`, `vision.test.ts`).

**Reste pour plus tard** : se débarrasser d'un corps ; soif, cuisine et chasse ; objets au sol et échanges entre survivants (phase 4) ; opérer un autre survivant (phase 4, ordres).

---

## Phase 4 — Troupe & ordres tactiques ✅

1. **Personnage incarné** (GDD 4.1) : un seul `Survivor` contrôlé à la fois ; changement de personnage incarné (clic, gâchettes manette).
2. **Mode auto** : les autres membres exécutent leur ordre, sinon appliquent leurs **préférences de mode auto** (suivre, rester, rentrer au camp, patrouiller ; attitude ; armes à feu ; seuil de fuite). Pathfinding sur la grille de tuiles (A* sur chunks chargés).
3. **États exclusifs** (GDD 4.2) — machine à états par survivant :
   - *Veille ciblée* (cône orienté, détection accrue dans le cône, riposte auto).
   - *Veille globale 360°* (rayon plus court).
   - *Construction* (incompatible avec la veille).
4. **Menu de planification** (GDD 4.2) : son ouverture (`Tab` / `Start`) **met le jeu en pause** ; on y configure chaque membre (ordre + préférences de mode auto), puis on reprend. Nécessite une pause propre de la simulation (ticker du monde arrêté, UI toujours active).
5. **Influence des caractéristiques** : `leadership` (moral/obéissance), `mentalHealth` (panique), connaissances `mechanics`/`engineering` (constructions et réparations possibles).
6. **Enseignement** (GDD 4.1) : lancer une leçon depuis le planificateur ; l'élève en mode auto suit son professeur pendant 10 minutes. Déclencheurs du besoin : ordres/rôles qui exigent une connaissance, puis événements vécus (au fil des phases suivantes).

**Définition de terminé** : avec 3 survivants, on ouvre le menu (pause), on poste 2 membres en veille, on reprend et on incarne le 3ᵉ pendant que les autres agissent seuls.

**Livré** : troupe de 3, changement d'incarné (`W`/`X`, `LT`/`RT`, clic), mode auto avec A*, ordres (suivre, tenir, veilles cône/360°, fouille, medic, leçon), préférences (comportement, attitude, armes à feu, seuil de fuite), défense auto par verrouillage de la cible la plus proche puis enchaînement, panique (`mentalHealth`, `leadership`), soins entre coéquipiers, planificateur en pause, leçons. En bonus : compétence propre à chaque arme et tir à la souris. **Reporté en phase 5** : l'état *Construction* et les connaissances `mechanics`/`engineering` (qui n'ont de sens qu'avec le camp), *rentrer au camp* et *patrouiller*.

---

## Phase 5 — Camp & persistance différentielle ✅

1. **Construction** (GDD 6, état exclusif *Construction* reporté de la phase 4) : barricades, murs, poste de guet, atelier ; mode placement sur grille, coût en matériaux, durée liée à l'état *Construction*.
2. **Interaction zombies ↔ structures** : les zombies attaquent les barricades ; réparation.
3. **Sauvegarde** (GDD 3) : seed + diff du monde (structures posées, conteneurs vidés, objets au sol) + état de la troupe (stats, inventaires, positions), sérialisés en JSON dans `localStorage` (puis IndexedDB si trop volumineux).
4. **Écran titre** : *Continuer* / *Nouvelle partie* (choix ou saisie de seed).

**Définition de terminé** : on quitte, on revient, le camp et la troupe sont intacts et le monde est identique.

**Livré** : mode construction (`B`, barre de structures, fantôme vert/rouge, file de chantiers), feu de camp, barricade, mur de planches, poste de guet (+7 tuiles de vue), atelier (ferraille → clous), coût payé une fois par chantier et travail coopératif, vitesse ×1,5 pour l'ingénierie/la mécanique, zombies qui foncent sur le camp et cassent ce qui les bloque, réparation, comportements *rentrer au camp* et *patrouiller*, sauvegarde auto en `localStorage` et écran titre *Continue* / *New game* / saisie de seed. En bonus : ondes de bruit visibles, hordes qui ne se forment qu'autour d'un zombie qui marche vers quelque chose, menu d'actions au clic droit qui met en pause. **Reste** : sauvegarder la mémoire du brouillard et les zombies.

---

## Phase 6 — Rencontres, dialogue & diplomatie ✅

1. **PNJ survivants** dans le monde (`NPC.ts` à étoffer) : presets parodiques + PNJ générés (stats aléatoires seedées).
2. **Système de dialogue** : boîtes de dialogue, questions emblématiques (*« Combien de zombies as-tu tués ? Combien d'humains ? Pourquoi ? »*), réponses influencées par `diplomacy`, `charisma`, `socialEngineering`.
3. **Issues** : recruter (rejoint la troupe), négocier (échange de ressources), attaquer (récupérer l'équipement, impact sur `mentalHealth`).
4. **PNJ hostiles** : groupes de pillards qui attaquent le camp.

**Définition de terminé** : la troupe peut grandir ou perdre des membres selon les choix du joueur.

**Livré** : inconnus seedés par chunk (4 parodies uniques + PNJ générés), cerveau des inconnus, dialogue en pause avec les trois questions et détection des mensonges, confiance, recrutement, échange, attaque, combat entre humains avec butin et choc psychologique, raids de pillards sur le camp, sauvegarde des recrues et des inconnus rencontrés. **Reste** : négocier la paix avec les pillards, groupes d'inconnus.

---

## Phase 7 — Événements, contenu & finitions

- **Événements aléatoires** (GDD 3) : largage de matériel, horde massive, survivant blessé, incendie.
- **Armes avancées** : munitions, rechargement, silencieux (réduit `soundVolume`), armes de jet (diversion sonore).
- **Scène `Settings`** (GDD 7) : volume musique, layout AZERTY/QWERTY/flèches, remapping des touches.
- **Audio** : effets sonores (pas, tirs, grognements) spatialisés selon la distance.
- **Cycle jour/nuit** (optionnel, à valider) : vision réduite la nuit, zombies plus actifs.
- **Véhicules** ✅ (livré en avance) : voitures, motos, vélos et chevaux seedés, états (en état, à sec, en panne, épave), conduite, passagers, carburant, réparation par un mécano, accidents qui détruisent l'avant, zombies écrasés, sauvegarde. **Reste** : véhicules pour les membres en mode auto, coffres, klaxon (diversion), chevaux qui paniquent.
- **Architecture** ✅ (livré en avance) : maisons à pièces, fenêtres où l'on voit en s'approchant (signalées par la lumière qui les traverse), étages par escalier, murs en autotiles façon RPG Maker, rendu 2.5D (sol incliné, maisons en volume avec façade et toit tant qu'on ne voit pas dedans).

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
9. **Connaissances** : `firstAid`, `medicine`, `mechanics`, `engineering`, `electricity`, `hunting`, `cooking`, `farming`, `gunsmithing`, `driving`, `lockpicking` sont des **connaissances sans niveau**, données par le **métier d'avant** et **transmissibles** (besoin personnel + professeur qui la possède + 3 apprentissages maximum + 10 minutes à suivre le professeur). Les 7 autres caractéristiques restent chiffrées et n'évoluent pas (GDD 4.1). Implémenté dans `src/data/knowledges.ts`, `src/data/backgrounds.ts` et `src/world/Knowledges.ts`.
7. **Voie commerciale** : le Réseau marchand (troc, boutiques, caravanes, monnaie) est validé (GDD 8.3).

10. **Besoin personnel** : déclenché par un ordre ou un rôle qui exige la connaissance, ou par un événement vécu ; d'autres déclencheurs pourront s'ajouter (GDD 4.1).

### Nouvelles questions ouvertes

Aucune pour le moment.
