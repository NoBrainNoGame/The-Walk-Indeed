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
- **Ton visuel & sonore** : Sombre, tendu, zombies inquiétants (pas cartoon), musique d'ambiance (`main.mp3`).

---

## 2. État d'avancement global

Légende :
- `[x]` **Implémenté** dans le code actuel
- `[~]` **Ébauché / Partiel**
- `[ ]` **Prévu** (à concevoir et coder)

---

## 3. Monde & Génération procédurale

- `[ ]` **Monde ouvert infini par graine (*seed*)** : génération déterministe autour du joueur (style *Minecraft*) sans avoir à stocker toute la map en sauvegarde.
- `[ ]` **Persistance différentielle** : la map se régénère depuis la seed ; seules les modifications du joueur (objets posés, murs, structures de camp) et l'état de la troupe sont sauvegardés.
- `[ ]` **Couches de rendu (`Survival`)** : `[x]` les 4 conteneurs existent (`floorStage`, `floorEffectsStage`, `characterStage` avec `sortableChildren`, `skyStage`), `[ ]` le sol, les décors (lacs, routes, bâtiments, végétation) et le ciel (oiseaux, fumée) restent à peupler.
- `[ ]` **Événements aléatoires** : apparition dynamique d'événements sur la map (loot de matériel, rencontres de survivants, dangers).

---

## 4. Personnages, Troupe & Diplomatie

### 4.1 Survivants & Caractéristiques
- `[x]` **Presets de survivants** (`src/lists/characters.ts`) :
  - `rick` — **Nick Grimes** (leadership, métabolisme, combat rapproché, charisme)
  - `carl` — **Charles Grimes** (diplomatie, charisme, leadership)
  - `daryl` — **Larry Dixon** (mécanique, métabolisme, santé mentale, leadership)
- `[x]` **10 caractéristiques (0–100)** (`src/lists/characteristics.ts`) : `diplomacy`, `leadership`, `closeCombatSkill`, `engineering`, `medicine`, `charisma`, `metabolism`, `socialEngineering`, `mechanics`, `mentalHealth`.
- `[~]` **Sélection & contrôle** (`Player.ts`, `Survival.ts`) : un survivant (`NPC`) peut être cliqué pour être sélectionné (`OutlineFilter` rouge) et déplacé au clavier/manette. `[ ]` Sélectionner le premier survivant par défaut, gérer un groupe de plusieurs survivants contrôlables, et ajouter une caméra/sélection fluide.

### 4.2 Recrutement, États & Diplomatie
- `[ ]` **Rencontres & Recrutement** :
  - Rencontrer des survivants (parodies TWD ou PNJ externes) lors de l'exploration.
  - Dialogue inspiré de la série (*« Combien de zombies as-tu tué ? Combien d'humains as-tu tué ? Pourquoi ? »*).
  - **Choix** : recruter dans la troupe, négocier (diplomatie), ou attaquer/tuer pour récupérer leur équipement.
- `[ ]` **États exclusifs des personnages (gestion de troupe)** :
  - **Veille ciblée** : surveiller une direction / un cône précis.
  - **Veille globale (360°)** : surveiller tout autour de soi.
  - **Construction** : bâtir ou réparer des structures du camp.
  - *Contrainte tactique* : un personnage en veille ne peut pas construire en même temps (nécessite au moins 2–3 survivants pour sécuriser un chantier).

---

## 5. Zombies, Bruit & Combat

### 5.1 Propagation sonore & IA Zombie
- `[x]` **Actions & volume sonore** (`src/lists/actions.ts`) :
  - `idle` (`0`), `walk` (`0.5`), `whisper` (`0.5`), `run` (`1`), `speak` (`1`), `build` (`2`), `scream` (`3`), `shot` (`10`), `explosion` (`20`).
  - Rayon sonore calculé : `soundVolume * 48 * 5`.
- `[x]` **Détection & comportement zombie** (`src/entities/Zombie.ts`) :
  - Rayon de détection de base (`48 * 3` px).
  - Détecte le joueur le plus proche si `dist < player.soundRadius + zombie.detectionRadius`.
  - Sinon, écoute les autres zombies bruyants pour suivre la horde ou errer aléatoirement.
  - Visualiseurs debug déjà en place (`_soundVisualizer` rouge sur `Player`, `_detectionVisualizer` vert sur `Zombie`).
- `[ ]` **Afflux continu** : spawn progressif et équilibré autour du viewport/camp plutôt qu'un batch fixe de 100 zombies au démarrage.

### 5.2 Santé, Combat & Armes
- `[~]` **Catalogue d'armes** : fichiers stubs `src/lists/weapons.ts` et `src/lists/weaponTypes.ts` créés (vides).
- `[ ]` **Système de combat & dégâts** : points de vie, morsures/attaques zombie, riposte au corps-à-corps et à distance (les coups de feu ont `soundVolume: 10` et attirent la horde).
- `[ ]` **Indicateurs d'action (`_actionBubble`)** : bulle au-dessus des personnages (`action-bubble.png`), à connecter aux états/actions réels en jeu.

---

## 6. Camp, Ressources & Survie

- `[ ]` **Récolte de ressources** : fouille de conteneurs/bâtiments, matériaux de construction, nourriture/soins (liés à `metabolism`, `medicine`).
- `[ ]` **Construction de camp** : poser des barricades, murs, postes de guet, ateliers (sauvegardés par position dans la persistance différentielle).

---

## 7. Contrôles, Scènes & Interface

- `[x]` **Écran titre (`TitleScreen`)** : fond animé, titre *"The Walk, Indeed"*, bouton *Start new game*, toggle musique (`music-on.png` / `music-off.png`) persisté dans `localStorage`.
- `[~]` **Paramètres (`Settings`)** : `src/lists/settings.ts` gère `music` et `musicVolume` dans `localStorage`, mais la scène `src/scenes/Settings.ts` est encore vide.
- `[x]` **Contrôles (`InputManager`)** :
  - Clavier AZERTY (`Z/Q/S/D` pour bouger, `E` Action, `Escape` Cancel, `Enter` Select, `Tab` Menu).
  - Manette XInput (stick gauche, D-Pad, A/B/X/Start).
- `[ ]` **Améliorations contrôles & HUD** : support QWERTY/flèches, bindings configurables, HUD de survie (vie, inventaire, membres de la troupe, ordres/états).
