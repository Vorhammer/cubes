# Cubes: Testszene Web-Konfigurator

Erster Test für rein webbasierte Konfiguratoren mit Three.js, ohne Grasshopper und ShapeDiver.

64 Würfel stehen anfangs als geschlossener Block (4 × 4 × 4). Ein Klick auf den Pfeil stößt sie von unten an: Sie fliegen auf Wurfparabeln unter Schwerkraft und landen in einer neuen, unregelmäßigen Formation. Ab dem fünften Wurf fällt der Stapel im Schnitt bei jedem zehnten Wurf wieder in den Block. Der zweite Knopf schickt die Würfel zurück in den Block.

Die Flugbahnen plant `planner.js` als Web Worker im Hintergrund, schon während des vorigen Flugs, so dass sich die Würfel im Flug möglichst nicht überschneiden.

Klang: Jeder Würfel klackt genau bei seiner Landung, beim ersten Nachfedern leiser noch einmal; beim Drücken eines Knopfs klingt derselbe Klack. Die Würfel starten schon beim Herunterdrücken. Die Aufnahmen stammen von Freesound (487829 und 487831, „Cardboard_Impact“, CC0).

Darstellung: Grund RGB 230, weiße Würfel, feine überstehende Kanten, harte Schatten. Gedreht wird nur um den Mittelpunkt.

Dateien:

- `index.html`: Szene, Animation, Bedienung (Würfeln, Zurücksetzen, Ton an/aus)
- `planner.js`: Bahnplaner (Kollisionsprüfung gedrehter Würfel, schrittweise Suche)
- `klack.mp3`: Einzelschläge Pappe auf Pappe
- `tools/build_klack.py`: baut `klack.mp3` aus den Freesound-Aufnahmen
