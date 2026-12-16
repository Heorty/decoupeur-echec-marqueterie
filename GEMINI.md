# Projet : Générateur SVG de Marqueterie pour Échiquier (Trotec)

## 1. Contexte et Objectif

Développer une **application web 100 % statique (client-side)**, directement déployable et utilisable sur **GitHub Pages (`github.io`)**, permettant de générer des fichiers de découpe laser `.svg` calibrés pour une découpeuse **Trotec**.

Le projet concerne la fabrication d'un **plateau d'échec pliant** composé de **2 demi-plateaux** (chacun contenant une grille de $8 \times 4$ cases, dimensions théoriques intérieures environ $280 \times 140\text{ mm}$, fond MDF environ $296 \times 143\text{ mm}$).

Le flux de travail de l'utilisateur est le suivant :

1. L'utilisateur ouvre l'application sur `github.io`, place le cadre d'un demi-plateau dans la Trotec et relève au pointeur rouge les coordonnées $(x, y)$ des **4 coins** réels.

2. L'application génère d'abord un **SVG pour découper le fond/cadre en MDF** correspondant exactement au quadrilatère mesuré (avec jeu/kerf paramétrable).

3. L'application génère ensuite **2 fichiers SVG de marqueterie** (un pour le placage **Clair/Blanc**, un pour le placage **Foncé/Noir**) en subdivisant le quadrilatère mesuré pour que les cases s'emboîtent parfaitement malgré les légers défauts d'équerrage du bois.

4. Le processus est répété indépendamment pour le second demi-plateau.

## 2. Stack Technique (Compatible GitHub Pages)

* **Architecture** : 100 % statique (aucun backend requis, aucun serveur à lancer).

* **Frontend** : HTML5 / CSS3 / JavaScript moderne (ES6+ modules), sans étape de build obligatoire (ou build statique simple vers `dist/` / racine) pour un déploiement immédiat sur GitHub Pages.

* **Géométrie (JS pur)** :

  * Calculs vectoriels 2D exacts en JavaScript : normalisation, interpolation bilinéaire, et compensation de kerf sur quadrilatère par **décalage exact des 4 droites d'arêtes selon leurs normales extérieures puis intersection des droites adjacentes** (garantit des coins vifs parfaits sans dépendance lourde).

* **Génération SVG & Export** :

  * Génération de chaînes XML/SVG propres avec contrôle strict des unités en `mm`.

  * Téléchargement direct côté navigateur via `Blob` + `URL.createObjectURL`.

  * Export `.zip` tout-en-un via `JSZip` (chargé par CDN ou inclus localement).

* **Persistance** : sauvegarde automatique de la dernière session dans `localStorage` + export/import de presets `.json`.

## 3. Spécifications Fonctionnelles

### A. Saisie des Mesures (Par demi-plateau)

* Nom / identifiant du demi-plateau (ex: `demi_plateau_1`, `demi_plateau_2`).

* Saisie des **4 points** $(x, y)$ en millimètres relevés sur la Trotec :

  * `P0` : Haut-Gauche $(x_0, y_0)$

  * `P1` : Haut-Droit $(x_1, y_1)$

  * `P2` : Bas-Droit $(x_2, y_2)$

  * `P3` : Bas-Gauche $(x_3, y_3)$

* **Normalisation automatique** : le programme recale automatiquement le quadrilatère près de l'origine $(0, 0)$ (tout en conservant sa forme exacte et son orientation) et affiche un résumé géométrique :

  * Longueurs des 4 côtés, longueurs des 2 diagonales, angles aux 4 coins et écart d'équerrage en mm.

* **Presets** : boutons pour sauvegarder / charger la configuration complète au format `.json`, plus restauration automatique via `localStorage`.

### B. Mode 1 : Découpe du Fond / Cadre MDF

* Génère un fichier SVG contenant le contour exact du quadrilatère défini par `P0..P3`.

* Paramètres dédiés au MDF :

  * **Compensation de kerf MDF** (en mm, positif pour agrandir, négatif pour réduire).

  * **Jeu d'assemblage / marge globale** (en mm, ex: `-0.2 mm` pour que le fond rentre facilement dans le cadre).

  * **Marge de bord** dans le SVG.

### C. Mode 2 : Marqueterie (2 SVG : Clair et Foncé)

* **Grille paramétrable** :

  * Nombre de colonnes $N$ (défaut : `8`) et de lignes $M$ (défaut : `4`).

  * Couleur de la case en haut à gauche (`Clair` ou `Foncé`) pour s'adapter facilement à chaque demi-plateau.

* **Subdivision par interpolation bilinéaire** :

  * Pour chaque sommet de grille $(u, v)$ avec $u \in \{0, \frac{1}{N}, \dots, 1\}$ et $v \in \{0, \frac{1}{M}, \dots, 1\}$ :
    

    $$
    P(u, v) = (1-u)(1-v)P_0 + u(1-v)P_1 + uvP_2 + (1-u)vP_3
    $$

  * Chaque case est un quadrilatère unique absorbant une fraction infime du défaut d'équerrage.

* **Compensation de Kerf (Trait de coupe)** :

  * Offset géométrique à coins vifs (miter) appliqué à chaque case.

  * Paramétrable indépendamment pour le placage **Clair** et le placage **Foncé** (défaut : `+0.08 mm` à `+0.12 mm`, ajustable finement).

* **Repérage des pièces (Gravure)** :

  * Option activable/désactivable : graver l'identifiant de chaque case (ex: `A1`, `B1`, ..., `H4`) au centre de la pièce.

  * Option **Miroir** (symétrie horizontale des pièces et du texte) si l'utilisateur découpe le placage face contre table pour éviter les traces de fumée.

  * Taille de police paramétrable.

### D. Gestion de la Feuille de Placage & Mise en Page (Nesting)

* Saisie des dimensions de la feuille de placage disponible :

  * **Largeur de feuille** (mm) et **Hauteur de feuille** (mm) (indépendantes ou communes pour Clair et Foncé).

  * **Marge de sécurité** autour de la feuille (défaut : `5 mm`).

  * **Espacement entre les pièces** (défaut : `2 mm`) pour éviter les doubles passages laser et la surchauffe du placage.

* **Respect du sens du fil du bois** :

  * Les pièces ne doivent **pas** être pivotées arbitrairement (option pour choisir une rotation globale de 0° ou 90° pour toute la planche afin de contrôler le sens du fil).

* **Placement automatique** :

  * Disposition en grille propre sur la feuille de placage.

  * Si les pièces dépassent la taille de la feuille, afficher une **alerte visuelle claire** et proposer la découpe sur plusieurs planches SVG (`planche_1`, `planche_2`, etc.).

## 4. Standards SVG pour Trotec (CRITIQUE)

Tous les fichiers `.svg` exportés doivent respecter strictement les conventions Trotec JobControl / Ruby :

* **Unités exactes 1:1 en millimètres** :

  * Attributs racine : `width="{W}mm" height="{H}mm" viewBox="0 0 {W} {H}"`.

* **Couleurs et épaisseurs** :

  * **Découpe** : `stroke="#FF0000"` (rouge pur), `stroke-width="0.01"` (ou `0.01mm`), `fill="none"`.

  * **Gravure de repérage** : `stroke="#0000FF"` (bleu pur) ou `fill="#0000FF"`, paramétrable.

  * **Cadre de la feuille (optionnel)** : affiché dans l'aperçu web, mais **exclu** (ou en couleur ignorée) dans le SVG final pour ne pas être découpé par erreur.

## 5. Interface Web & Rendus Visuels

L'interface doit être claire, réactive (calcul instantané à chaque frappe) et organisée en 2 colonnes :

1. **Panneau de gauche (Paramètres)** :

   * Accordéons ou onglets propres : *1. Mesures 4 points*, *2. Grille & Kerf*, *3. Feuilles de placage*, *4. Options Trotec & Repérage*.

   * Mise à jour en temps réel de l'aperçu à chaque modification de paramètre.

2. **Panneau de droite (Rendus visuels & Export)** :

   * Onglets de prévisualisation SVG en temps réel (avec zoom/pan ou ajustement automatique) :

     * **Vue Assemblée** : affiche le damier complet dans le quadrilatère mesuré (avec les côtes et les angles).

     * **Planche MDF** : aperçu du quadrilatère MDF.

     * **Planche Placage Clair** : aperçu des pièces placées sur la feuille (avec bordures de la feuille en pointillés).

     * **Planche Placage Foncé** : idem pour les pièces foncées.

   * **Boutons d'export** :

     * Télécharger `mdf.svg`

     * Télécharger `marqueterie_clair.svg`

     * Télécharger `marqueterie_fonce.svg`

     * Télécharger tout en un `.zip` (incluant le `.json` de configuration).

## 6. Structure du Projet & Déploiement GitHub Pages

Structure statique simple à la racine du dépôt (prête pour `Settings > Pages > Deploy from a branch: main / (root)`) :

* `index.html` : structure de l'interface et onglets d'aperçu.

* `style.css` : design moderne, propre et responsive.

* `js/geometry.js` : normalisation des 4 points, interpolation bilinéaire, offset à coins vifs (kerf), mise en miroir, et placement sur feuille de placage.

* `js/svgExport.js` : génération des chaînes SVG Trotec 1:1 en mm et téléchargement `Blob` / `JSZip`.

* `js/app.js` : gestion de l'état, `localStorage`, import/export `.json` et rendu temps réel.

* `README.md` : instructions courtes d'utilisation et de déploiement sur GitHub Pages.