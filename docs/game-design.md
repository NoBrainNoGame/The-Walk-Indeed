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
- `[~]` **Couches de rendu (`Survival`)** : `[x]` les conteneurs existent (`floorStage`, `floorEffectsStage`, `debugStage`, `characterStage` avec `sortableChildren`, `skyStage`), `[ ]` le sol, les décors (lacs, routes, bâtiments, végétation) et le ciel (oiseaux, fumée) restent à peupler.
- `[x]` **Caméra (`src/world/Camera.ts`)** : centre l'écran sur la position moyenne des survivants ; le monde est en coordonnées monde, la caméra expose le rectangle visible (`camera.view`). Culling automatique via le `CullerPlugin` de Pixi.
- `[ ]` **Événements aléatoires** : apparition dynamique d'événements sur la map (loot de matériel, rencontres de survivants, dangers).

---

## 4. Personnages, Troupe & Diplomatie

### 4.1 Survivants & Caractéristiques
- `[x]` **Presets de survivants** (`src/data/characters.ts`) :
  - `rick` — **Nick Grimes** (leadership, métabolisme, combat rapproché, charisme)
  - `carl` — **Charles Grimes** (diplomatie, charisme, leadership)
  - `daryl` — **Larry Dixon** (mécanique, métabolisme, santé mentale, leadership)
- `[x]` **10 caractéristiques (0–100)** (`src/data/characteristics.ts`) : `diplomacy`, `leadership`, `closeCombatSkill`, `engineering`, `medicine`, `charisma`, `metabolism`, `socialEngineering`, `mechanics`, `mentalHealth`.
- `[~]` **Sélection & contrôle** (`src/world/Survivor.ts`, `Survival.ts`) : la partie démarre avec **Nick Grimes** (`rick`) sélectionné (`OutlineFilter` rouge) et déplaçable au clavier/manette ; cliquer un survivant le sélectionne à la place des autres (`Survival.select`). `[ ]` Gérer un groupe de plusieurs survivants contrôlables et une caméra lissée.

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
- `[x]` **Actions & volume sonore** (`src/data/actions.ts`) :
  - `idle` (`0`), `walk` (`0.5`), `whisper` (`0.5`), `run` (`1`), `speak` (`1`), `build` (`2`), `scream` (`3`), `shot` (`10`), `explosion` (`20`).
  - Rayon sonore calculé : `soundVolume * SOUND_RADIUS_PER_VOLUME` (`48 * 5` px, `src/utils/constants.ts`).
- `[x]` **Détection & comportement zombie** (`src/world/Zombie.ts`) :
  - Rayon de détection de base `ZOMBIE_DETECTION_RADIUS` (`48 * 3` px), vitesse aléatoire `0.2`–`0.8`.
  - Les zombies « écoutent » toutes les `ZOMBIE_DECISION_INTERVAL_MS` (100 ms, décalé par zombie) ; le déplacement reste calculé à chaque frame.
  - Détecte le survivant le plus proche si `dist < survivor.soundRadius + ZOMBIE_DETECTION_RADIUS` et marche vers sa position.
  - Sinon, écoute les zombies voisins (grille spatiale `src/world/SpatialGrid.ts`) dont le bruit l'atteint : s'il en entend 2 ou 3, il rejoint le plus proche ; sinon il adopte le cap du plus proche qui poursuit déjà un bruit (ou du plus proche tout court) ; s'il n'entend rien, il erre.
  - Visualiseurs debug (rayon sonore rouge des survivants, rayon de détection vert des zombies) dans `debugStage`, **masqués par défaut et affichés avec `F3`**.
- `[~]` **Apparition des zombies** : `ZOMBIE_COUNT` (100) zombies apparaissent au démarrage juste hors du champ de la caméra. `[ ]` Afflux continu : spawn progressif et équilibré autour du viewport/camp.

### 5.2 Santé, Combat & Armes
- `[ ]` **Catalogue d'armes** : types d'armes et armes à définir dans `src/data/` (les fichiers vides ont été retirés).
- `[ ]` **Système de combat & dégâts** : points de vie, morsures/attaques zombie, riposte au corps-à-corps et à distance (les coups de feu ont `soundVolume: 10` et attirent la horde).
- `[~]` **Indicateurs d'action (`_actionBubble`)** : bulle au-dessus des survivants (`action-bubble.png`) affichant l'action courante dès le premier changement d'action. `[ ]` Ne l'afficher que pour les actions significatives et la connecter aux états de troupe.

---

## 6. Camp, Ressources & Survie

- `[ ]` **Récolte de ressources** : fouille de conteneurs/bâtiments, matériaux de construction, nourriture/soins (liés à `metabolism`, `medicine`).
- `[ ]` **Construction de camp** : poser des barricades, murs, postes de guet, ateliers (sauvegardés par position dans la persistance différentielle).

---

## 7. Contrôles, Scènes & Interface

- `[x]` **Écran titre (`TitleScreen`)** : fond animé, titre *"The Walk, Indeed"*, bouton *Start new game*, toggle musique (`music-on.png` / `music-off.png`) persisté dans `localStorage`.
- `[~]` **Paramètres** : `src/data/settings.ts` gère `music` et `musicVolume` dans `localStorage`. `[ ]` Scène de paramètres à créer (le fichier vide a été retiré).
- `[x]` **Contrôles (`InputManager`)** :
  - Clavier AZERTY (`Z/Q/S/D` pour bouger, `E` Action, `Escape` Cancel, `Enter` Select, `Tab` Menu).
  - Manette XInput (stick gauche, D-Pad, A/B/X/Start).
  - `F3` : affiche/masque les visualiseurs de debug.
- `[ ]` **Améliorations contrôles & HUD** : support QWERTY/flèches, bindings configurables, HUD de survie (vie, inventaire, membres de la troupe, ordres/états).
