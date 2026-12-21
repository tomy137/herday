# Moteur d'Inference HerDay

> Ce document decrit en langage humain la logique du moteur d'inference de HerDay.
> Il est destine aux contributeurs, utilisateurs curieux et non-developpeurs.
> Le code source correspondant se trouve dans `backend/app/services/cycle_engine.py`.

---

## 1. Glossaire

| Terme | Definition |
|---|---|
| **Cycle menstruel** | Periode allant du premier jour des regles au jour precedant les regles suivantes. Dure 29 a 30 jours en moyenne, le plus souvent entre 21 et 35. Environ 13 % des cycles font 28 jours (Bull 2019). |
| **Menstruation** | Phase de saignement (les "regles"). Dure generalement 3 a 7 jours. |
| **Phase folliculaire** | Phase apres les regles ou le corps se prepare a l'ovulation. Les oestrogenes augmentent. C'est la partie dont la duree varie le plus. |
| **Ovulation** | Liberation d'un ovule par l'ovaire, en moyenne 12 a 14 jours avant les regles suivantes. Le jour exact ne se lit pas dans un calendrier. La fertilite couvre les 5 jours d'avant et le jour meme. |
| **Phase luteale** | Phase apres l'ovulation. La progesterone augmente puis diminue. Dure 12 a 14 jours en moyenne, et varie aussi chez une meme femme. C'est pendant cette phase que le SPM peut apparaitre. |
| **SPM** | Syndrome premenstruel. Ensemble de symptomes (irritabilite, fatigue, sensibilite) qui peuvent apparaitre dans les jours precedant les regles. |
| **Methode Ogino** | Methode de calcul basee sur le calendrier. Elle suppose une phase luteale de 14 jours et place l'ovulation a `longueur_du_cycle - 14`. HerDays s'en sert comme d'un repere, pas comme d'une date. |

---

## 2. Comment le moteur calcule les phases

### Regle de base

Le moteur compte a rebours depuis les prochaines regles estimees :

```
Repere d'ovulation = Longueur du cycle - 14 jours
```

C'est une **convention**, qui sert a placer les phases et donne le jour d'ovulation estime (un soleil dans le calendrier).

### Periode de fertilite : 7 jours

```
Periode de fertilite = du jour L - 19 au jour L - 13   (J9 a J15 pour un cycle de 28 jours)
```

- Les 5 jours avant l'ovulation estimee et le jour meme (Wilcox 2000, doi:10.1136/bmj.321.7271.1259), plus le lendemain comme marge.
- Largeur fixe, pour rester lisible : c'est un choix. Il faudrait 8 jours pour situer l'ovulation 9 fois sur 10 (Johnson 2018, doi:10.1080/03007995.2018.1475348), donc des jours fertiles peuvent tomber en dehors.

### Prochaines regles : une date et sa marge

```
Date estimee = debut du cycle + moyenne des 6 derniers cycles
Marge = date estimee +/- son ecart habituel
```

L'ecart habituel est l'ecart-type de ses 6 derniers cycles mesures, melange a un ecart typique de 4 jours qui compte comme 3 cycles (Li 2023, doi:10.1038/s41746-023-00848-1 : 3,8 jours a 35-39 ans, davantage avant 20 ans et apres 45 ans). Sans ce melange, deux cycles identiques passeraient pour une regularite parfaite. Le poids de 3 cycles est notre choix. Aucune date n'est donnee une fois les regles en retard.

### Decoupage en phases

Pour un cycle donne, les phases sont decoupees ainsi :

| Phase | Jours (cycle 28j, regles 5j) | Description |
|---|---|---|
| **Menstruation** | Jour 1 a 5 | Du debut des regles a la fin des saignements |
| **Post-menstruelle** | Jour 6 a 9 | Apres les regles |
| **Pre-ovulatoire** | Jour 10 a 11 | Les 2 jours d'avant |
| **Ovulation estimee** | Jour 12 a 16 | 5 jours autour du repere |
| **Post-ovulatoire** | Jour 17 a 22 | Apres le repere |
| **Pre-menstruelle** | Jour 23 a 28 | 6 derniers jours du cycle |

Ces limites sont une convention : aucune etude ne les valide au jour pres.

### Quand la longueur du cycle est inconnue

Si l'app n'a pas encore assez de donnees, elle utilise les valeurs par defaut :
- **Longueur du cycle** : 28 jours
- **Duree des regles** : 5 jours
- **Phase luteale** : 14 jours (convention)

Ces valeurs sont remplacees par les moyennes reelles de l'utilisatrice des que des cycles sont enregistres : moyenne des **6 derniers** cycles mesures (deux debuts notes), pas de tout l'historique, pour suivre un changement de fond en quelques mois. La duree declaree a l'inscription compte tant qu'il y a moins de 6 cycles mesures et que son cycle est en cours. Un cycle termine garde sa vraie duree : les mois passes ne sont pas redessines quand la moyenne bouge.

---

## 3. Comment les evenements alimentent le moteur

### Principe

L'utilisateur ne remplit pas de formulaire. Il signale des **evenements** au fil de l'eau. Le moteur reconstruit les cycles a partir de ces signaux.

### Tableau des evenements et leurs effets

| Evenement | Poids | Effet sur le moteur |
|---|---|---|
| `period_started` | **Fort** | Cree un nouveau cycle confirme. Ferme le cycle precedent. C'est l'ancre principale. |
| `period_ended` | **Fort** | Calcule la duree des regles (date fin - date debut + 1). Ne deplace ni l'ovulation ni les prochaines regles (voir ci-dessous). |
| `period_predicted` | **Fort** | Cree un cycle "infere" avec une confiance reduite de moitie. Utile quand la compagne donne une date approximative. |
| `period_late` | **Aucun** | Note seulement : le cycle s'allonge de lui-meme tant qu'aucun debut n'est saisi. |
| `mood_*` | **Aucun** | L'humeur indique trop mal la phase (Romans 2012, doi:10.1016/j.genm.2012.07.003) : elle ne sert ni aux dates, ni a la confiance. |

### Fin des regles : supposee, sauf si elle est saisie

- **Rien n'est saisi** : la duree est supposee egale a la moyenne des durees deja saisies, ou a 5 jours s'il n'y en a aucune. Les durees supposees n'entrent jamais dans cette moyenne.
- **Le dernier jour est saisi** (par l'un ou l'autre) : ce cycle-la utilise sa vraie duree, de 1 a 14 jours. Seule la frontiere menstruation / post-menstruation bouge.
- **Rien d'autre ne change** : ni la date des prochaines regles, ni l'ovulation, ni la duree du cycle.

Pourquoi ne pas s'en servir pour predire la suite :

- L'ovulation et les regles suivantes dependent surtout de la phase folliculaire, qui explique l'essentiel des ecarts de duree d'un cycle a l'autre. Correlation avec la duree du cycle : 0,83 pour la phase folliculaire, 0,26 pour la phase luteale (Fehring 2006, doi:10.1111/j.1552-6909.2006.00051.x).
- Le lien entre duree des regles et duree du cycle existe, mais il est minuscule : correlation de 0,17, soit environ 3 % des ecarts (Fehring 2006, 141 femmes, 1 060 cycles). Sur 612 613 cycles, les regles durent 0,5 jour de moins dans les cycles de moins de 21 jours et 0,2 jour de plus dans ceux de plus de 35 jours, pour une moyenne de 4,0 +/- 1,5 jours (Bull 2019, doi:10.1038/s41746-019-0152-7).
- Chez une meme femme, la duree des regles est assez stable : l'ecart entre les plus courtes et les plus longues depasse 3 jours chez 11,6 % des femmes seulement, alors que la duree du cycle varie de plus de 7 jours chez 43 % (581 femmes, 3 324 cycles, doi:10.1111/ppe.12644). La moyenne des durees saisies est donc une bonne estimation pour la suite.

Aucune etude trouvee ne montre que la duree des regles d'un cycle permet de predire la date des suivantes.

### Exemple concret

**Scenario** : L'utilisateur signale `period_started` le 1er mars.

1. Le moteur cree un nouveau cycle confirme avec `start_date = 1er mars`
2. Si un cycle precedent existait, il est ferme : `end_date = 28 fevrier`, et sa longueur est calculee
3. Le moteur calcule la duree moyenne des 6 derniers cycles mesures
4. La phase actuelle est recalculee pour le tableau de bord
5. Le calendrier est mis a jour avec les nouvelles predictions

**Scenario** : 28 jours plus tard, l'utilisateur signale un nouveau `period_started` le 29 mars.

1. Le cycle du 1er mars est ferme : longueur = 28 jours
2. Un nouveau cycle confirme commence le 29 mars
3. Le systeme passe en etat `LEARNING` (2 cycles confirmes)
4. Les predictions utilisent maintenant la longueur moyenne reelle (28j)

### Cascade de recalcul

```
Nouvel evenement signale
    |
    v
Recalcul de TOUS les cycles (depuis le debut)
    |
    v
Mise a jour de l'etat du systeme (UNKNOWN -> CONFIDENT)
    |
    v
Recalcul des phases (aujourd'hui et calendrier)
    |
    v
Mise a jour du tableau de bord
```

Le recalcul complet garantit la coherence : si l'utilisateur corrige une date passee, tout est recalcule.

---

## 4. Comment la confiance evolue

### Etats du systeme

La confiance porte sur la date des **prochaines regles**, jamais sur l'ovulation.

| Etat | Condition | Score | Ce que voit l'utilisateur |
|---|---|---|---|
| **UNKNOWN** | Aucun evenement | 0.0 | "Pas encore de donnees" |
| **ESTIMATING** | Signaux faibles uniquement | 0.2 | "Estimation tres approximative" |
| **PARTIAL** | 1 cycle confirme | 0.3 | "Estimation approximative" |
| **LEARNING** | 2 cycles confirmes | 0.5 | "Premiere estimation" |
| **CONFIDENT** | 3+ cycles confirmes | 0.75 | "Estimation affinee" |

- Le score ne depasse jamais 0,75 : un calendrier peut toujours se tromper de quelques jours.
- Il est plafonne a 0,5 quand son ecart habituel atteint 5 jours (cycles irreguliers).

### Exemples

- **Marie vient d'installer l'app** : 0 evenement → UNKNOWN (confiance 0.0). L'app affiche du contenu educatif et des boutons d'action.

- **1 semaine plus tard**, il signale "Elle a ses regles" → 1 cycle confirme → PARTIAL (confiance 0.3). L'app predit la prochaine date en utilisant un cycle de 28 jours par defaut.

- **1 mois plus tard**, il signale a nouveau "Elle a ses regles" → 2 cycles confirmes → LEARNING (confiance 0.5). L'app connait maintenant la vraie longueur du cycle.

- **Encore 1 mois plus tard**, troisieme signalement → 3 cycles → CONFIDENT (confiance 0.75, ou 0.5 si les cycles sont irreguliers).

---

## 5. Limites connues

### Ce que l'app NE fait PAS

- **L'app ne remplace pas un suivi medical.** Elle ne donne pas de diagnostic et ne doit pas etre utilisee comme methode de contraception.
- **L'humeur ne sert pas au calcul.**
- **Les cycles irreguliers reduisent la confiance** et elargissent la marge.
- **La precision augmente avec le temps.** L'app fonctionne mieux apres 2-3 cycles confirmes. Les premieres predictions sont approximatives.

### Cas particuliers

- **Cycle tres long (> 45 j)** : presque toujours un debut oublie. Il est decoupe en plusieurs cycles estimes.
- **Contraception hormonale** (pilules, patch, anneau, sterilet hormonal, implant, injection) : ni phases ni ovulation ne sont affichees, seulement les regles. Leur prevision n'est gardee que pour la pilule combinee, le patch et l'anneau (`SCHEDULED_BLEEDING`) : avec les autres methodes, seules les regles notees s'affichent (`period_logged`). Les echos, classes par phase, sont masques. Chacun regle son propre affichage : sa reponse a elle n'est jamais transmise a l'autre. L'ancienne reponse « oui » reste acceptee.
- **Ovulation et fertilite** : simple estimation, pas une methode contraceptive fiable (Peragallo Urrutia 2018).

Les choix et leurs sources sont presentes dans l'app : Reglages > « Nos choix, etudes a l'appui » (`frontend/src/constants/studies.ts`, `evidence.json`).
