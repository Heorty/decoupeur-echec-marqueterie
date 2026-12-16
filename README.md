# Générateur SVG de Marqueterie pour Échiquier (Trotec)

Application web 100 % statique (client-side) permettant de générer des fichiers `.svg` calibrés à l'échelle 1:1 en millimètres pour découpeuse laser **Trotec** (JobControl / Ruby), destinée à la fabrication d'un plateau d'échecs pliant en marqueterie (2 demi-plateaux de 8×4 cases).

## Fonctionnalités

- **Saisie des 4 points réels (P0..P3)** relevés au pointeur rouge sur le cadre dans la Trotec, avec recalage automatique près de `(0, 0)` et calcul de l'équerrage (côtés, diagonales, angles).
- **Mode 1 · Fond / Cadre MDF** : découpe du quadrilatère exact avec compensation de kerf et jeu d'assemblage.
- **Mode 2 · Marqueterie (Clair & Foncé)** :
  - Subdivision bilinéaire exacte de la grille `N × M` (par défaut `8 × 4`).
  - Compensation de kerf à coins vifs (miter offset) indépendante pour le placage clair et le placage foncé.
  - Gravure des repères (`A1`..`H4`), mode Miroir pour découpe face contre table, et rotation globale `0°` / `90°` pour respecter le sens du fil du bois.
  - Placement automatique (nesting) sur feuille(s) de placage avec gestion multi-planches.
- **Standards Trotec 1:1 mm** :
  - Découpe : `#FF0000`, `stroke-width="0.01"`, `fill="none"`.
  - Gravure : `#0000FF` (remplissage raster ou trait vectoriel 0.01 mm).
- **Export** : téléchargement individuel `.svg`, export groupé `.zip` (avec configuration `.json`), et sauvegarde automatique dans `localStorage`.

## Utilisation

1. Ouvrir l'application (en local via un serveur statique ou sur GitHub Pages).
2. Saisir les coordonnées `(x, y)` des 4 coins relevés sur la Trotec.
3. Ajuster le kerf MDF, le jeu et les kerfs de marqueterie.
4. Vérifier les aperçus en temps réel (*Vue Assemblée*, *Planche MDF*, *Placage Clair*, *Placage Foncé*).
5. Télécharger les fichiers `.svg` ou l'archive `.zip`.

## Déploiement sur GitHub Pages

1. Pousser ce dépôt sur GitHub (`main`).
2. Aller dans **Settings > Pages**.
3. Sous **Build and deployment**, choisir **Deploy from a branch**, sélectionner `main` et `/ (root)`.
4. L'application est immédiatement accessible sur `https://<utilisateur>.github.io/<depot>/`.
