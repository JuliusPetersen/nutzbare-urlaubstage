# Nutzbare Urlaubstage

Eine Woche Antalya hat acht Reisetage. Nach den Flügen vom Sommer 2026 sind davon im Mittel 6,5 nutzbar, weil Ankunft und Abflug den ersten und den letzten Tag anschneiden. Dieses Projekt macht daraus eine Zahl, die man im Pauschalreisevergleich gegen den Preis halten kann.

Seite: https://nutzbare-urlaubstage.bot-pulse.workers.dev

Unabhängige Arbeitsprobe von Julius Petersen, Dezember 2026, aus öffentlichen Daten. Nicht von CHECK24 beauftragt oder geprüft.

## Was drin ist

| Ergebnis | Datei |
|---|---|
| Seite mit Rechner, allen Flugkombinationen und Befunden | `public/index.html`, `public/app.js` |
| Entscheidungsvorlage, eine Seite | `public/entscheidungsvorlage.pdf` |
| Rechenregel für Browser und Auswertung | `public/metric.js`, `analysis/metric.py` |
| 40 Beispielwünsche, Regeln dazu und Antworten der Modelle | `data/` |

## Die Rechenregel

Gezählt wird die Zeit im Hotel zwischen 8 und 22 Uhr. Von der Landung bis zum Hotel vergehen 2 Stunden, vom Hotel bis zum Rückflug 3,5 Stunden. Sieben Nächte sind acht Reisetage, sechs davon sind immer voll. Der erste und der letzte Tag zählen anteilig. Ein Reisetag kostet den Preis pro Person geteilt durch alle Reisetage. So hat das Amtsgericht München 2026 gerechnet (191 C 7747/26).

## Befunde

1. Beste und schlechteste Kombination derselben Airline am selben Tag liegen nach Mallorca und Ibiza im Mittel 0,9 Tage auseinander, nach Antalya 0,4. Nach Kos und Rhodos gibt es kaum Auswahl.
2. Die drei Flugzeit-Abschnitte morgens, mittags und abends erfüllen höchstens 25 von 38 Wünschen mit Zeitbezug. Claude Sonnet erfüllt mit Uhrzeiten am Hotel 35, Claude Haiku 28.
3. Vier andere Annahmen zu Transfer, Tageszeit und Airline ändern die Mittelwerte um höchstens 0,1 Tage und den Abstand nach Mallorca auf 0,8 bis 1,0 Tage.

## Grenzen

- Keine Angebotspreise. Ob bessere Flugzeiten schon heute mehr kosten, ist offen.
- Die Daten zeigen geflogene Zeiten, keinen Flugplan. Rückflüge zwischen 0 und 3 Uhr fehlen, weil es meist verspätete Abendflüge vom Vortag sind. Diese Regel kam erst nach dem ersten Durchlauf dazu. Ohne sie kamen die Abschnitte auf 21 statt 25 Treffer und das große Modell auf 36 statt 35.
- Im August 2024 enthielten die Daten auf den verglichenen Strecken nach Mallorca und Antalya 51 bis 73 Prozent der offiziell gezählten Abflüge.
- Die Wünsche hat ein Sprachmodell geschrieben. Die Regeln, was ein Wunsch in Stunden bedeutet, wurden vor dem Test festgelegt (Commit c12b8ca), aber von derselben Seite, die auch die Uhrzeitfelder entworfen hat. Jedes Modell hat alle 40 Wünsche einmal übersetzt.
- Die Zahl sagt nichts über Schlaf. Die Liste zeigt kurze Nächte deshalb gesondert an.

## Selbst ausführen

Python 3.9 oder neuer und Node 20 oder neuer.

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python analysis/flights.py   # lädt fünf Monatsdateien nach .cache (rund 240 MB)
.venv/bin/python analysis/wishes.py    # wertet die Übersetzungen der Wünsche aus
.venv/bin/python analysis/export.py    # schreibt public/data
.venv/bin/python analysis/coverage.py  # Abgleich mit Eurostat, August 2024 (rund 90 Sekunden)
node --test tests/page.test.mjs
python3 -m http.server 8943 --bind 127.0.0.1 --directory public
```

## Quellen

Flüge: [OPDI Flight List v0.0.2](https://www.opdi.aero/flight-list-data), EUROCONTROL Performance Review Commission mit OpenSky Network, frei nutzbar. Alle weiteren Quellen stehen auf der Seite. Gebaut mit Claude Code.
