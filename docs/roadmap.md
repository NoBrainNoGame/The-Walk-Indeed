# The Walk, Indeed — Plan de développement

> Plan dérivé de [`game-design.md`](./game-design.md) (GDD) et de l'état actuel de `src/`.
> Chaque phase se termine par une version **jouable** et par la mise à jour des cases `[x]`/`[~]`/`[ ]` du GDD.
> L'ordre suit une logique de dépendances : on ne construit pas un camp avant d'avoir un monde, ni une troupe avant d'avoir un combat.

---

## Vue d'ensemble

| Phase | Objectif | Sections GDD | Résultat jouable |
|---|---|---|---|
| 0 | Assainir les fondations | — (dette technique) | Même jeu, stable et performant |
| 1 | Boucle de survie minimale | 4.1, 5.1, 5.2, 7 | Survivre le plus longtemps possible face à un afflux de zombies |
| 2 | Monde procédural par seed | 3 | Explorer un monde infini et déterministe |
| 3 | Ressources, inventaire & HUD | 6, 7 | Fouiller, ramasser, se soigner, s'équiper |
| 4 | Troupe & ordres tactiques | 4.1, 4.2 (états) | Contrôler plusieurs survivants, veille/construction |
| 5 | Camp & persistance | 3, 6 | Construire un camp et retrouver sa partie |
| 6 | Rencontres & diplomatie | 4.2 | Recruter, négocier ou attaquer des survivants |
| 7 | Événements, contenu & finitions | 3, 5.2, 7 | Version « contenu complet » |

---

## Phase 0 — Fondations techniques

Problèmes constatés dans le code actuel, à corriger avant d'empiler des features :

- [ ] **Texture partagée détruite** : `Character.onDestroy()` appelle `_spriteSheet.destroy(true)` sur une ressource issue d'`Assets.load()` → casse tous les personnages qui partagent le sprite (viole les guardrails de `CLAUDE.md`).
- [ ] **Allocation par frame** : `Player.onUpdate()` crée un `OutlineFilter` à chaque tick → instancier un filtre unique et ne changer que `filters` lors du changement de sélection.
- [ ] **Culling viewport** : chaque `ContainerEntity` lance sa propre boucle `requestAnimationFrame` et alloue un `Rectangle` par frame, plus des `console.log` → centraliser le culling dans le ticker de la scène (un seul passage, `Rectangle` réutilisé).
- [ ] **Delta time** : les déplacements (`velocity * speed`) dépendent du framerate → multiplier par `ticker.deltaTime`.
- [ ] **IA zombie en O(n²)** : chaque zombie parcourt tous les joueurs et tous les zombies à chaque frame avec `filter`/`toSorted` → grille spatiale (*spatial hash*) + décision IA cadencée (≈ 5–10 fois/s, déjà noté en `todo`).
- [ ] **Coordonnées écran vs monde** : `addZombie()` place les zombies autour de l'écran en coordonnées écran, pas autour de la caméra → introduire une notion de `Camera` (position monde, rectangle visible).
- [ ] **Debug** : regrouper `_soundVisualizer` / `_detectionVisualizer` derrière un flag debug (touche `F3` par ex.).
- [ ] Constantes magiques (`48`, `48 * 5`, `48 * 3`) → module `src/utils/constants.ts` (`TILE_SIZE`, `SOUND_RADIUS_FACTOR`, …).

**Définition de terminé** : `bunx tsc --noEmit` et `bunx eslint .` passent, 100+ zombies à 60 fps, aucun comportement de jeu changé.

---

## Phase 1 — Boucle de survie minimale (*vertical slice*)

But : une partie qui commence, a un enjeu et se termine.

1. **Sélection & caméra** (GDD 4.1)
   - Sélectionner le premier survivant par défaut (`addPlayer(..., { select: true })`).
   - Caméra qui suit le survivant sélectionné avec lissage (lerp) au lieu de la moyenne brute de tous les joueurs.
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
6. **Fin de partie** : écran *Game Over* (temps survécu, zombies tués) → retour à l'écran titre.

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
3. **Ressources** (GDD 6) : nourriture (faim liée à `metabolism`), soins (efficacité liée à `medicine`), matériaux de construction.
4. **Bruit de fouille** : fouiller émet un son (nouvelle action ou réutilisation de `build`).
5. **HUD** (GDD 7) : barre de vie, faim, arme équipée, munitions, mini-liste de la troupe.

**Définition de terminé** : explorer est récompensé ; on peut mourir de faim ou survivre grâce aux soins.

---

## Phase 4 — Troupe & ordres tactiques

1. **Multi-survivants** (GDD 4.1) : plusieurs `Player` contrôlables, changement de survivant (clic, `Tab`/gâchettes manette).
2. **Suivi** : les survivants non sélectionnés suivent le leader (pathfinding simple sur la grille de tuiles, A* sur chunks chargés).
3. **États exclusifs** (GDD 4.2) — machine à états par survivant :
   - *Veille ciblée* (cône orienté, détection accrue dans le cône, riposte auto).
   - *Veille globale 360°* (rayon plus court).
   - *Construction* (incompatible avec la veille).
4. **Interface d'ordres** : menu radial ou raccourcis pour assigner un état.
5. **Influence des caractéristiques** : `leadership` (moral/obéissance), `mentalHealth` (panique), `mechanics`/`engineering` (vitesse de construction).

**Définition de terminé** : avec 3 survivants, on peut en poster 2 en veille pendant que le 3ᵉ agit.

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

## Questions ouvertes pour le game design

1. **Condition de défaite** : la partie se termine-t-elle à la mort du dernier survivant, ou du personnage principal (Nick Grimes) ?
2. **Mort permanente** des membres de la troupe ? Zombification après morsure ?
3. **Contrôle direct vs indirect** : le joueur dirige-t-il toujours un seul survivant au clavier, ou peut-il donner des ordres de déplacement (clic) à plusieurs ?
4. **Temps** : jeu en temps réel pur, ou pause active pour donner des ordres ?
5. **Objectif long terme** : survie infinie (score) ou objectifs/scénario ?

Les réponses à ces questions doivent être reportées dans `game-design.md` avant d'attaquer les phases concernées (1 pour les questions 1–2, 4 pour les questions 3–4).
