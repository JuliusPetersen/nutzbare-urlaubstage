# Nutzbare Urlaubstage

Wer eine Woche Mallorca bucht, kann am selben Tag vom selben Flughafen sehr verschieden fliegen. Zwischen bester und schlechtester Kombination liegen im Median 1,2 Urlaubstage. Dieses Projekt macht daraus eine Zahl, die man im Pauschalreisevergleich gegen den Preis halten kann.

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

1. Beste und schlechteste Kombination eines Tages vom selben Flughafen liegen nach Mallorca im Median 1,2 Urlaubstage auseinander, nach Ibiza und Antalya 0,5. Hin- und Rückflug sind dabei immer von derselben Airline. Nach Rhodos, Faro und Kos macht die Wahl an höchstens 35 Prozent der Tage mit Auswahl einen halben Tag aus.
2. Drei Flugzeit-Abschnitte erfüllen für Mallorca bis zu 33 von 38 Zeitwünschen, für Antalya nur 27. Claude Sonnet kommt mit Uhrzeiten am Hotel auf 36 und 33. Ein Regler für die Abflugzeiten käme bestenfalls auf 36 und 35.
3. Der Grund für Antalya sind Nachtflüge. Nach einem Start zwischen 0 und 3 Uhr bleiben im Median 7,7 Tage, nach einem Start ab 17 Uhr 6,1.
4. Sechs andere Annahmen zu Transfer, Tageszeit, Airline, Zimmer und Verspätung ändern die Mediane um rund 0,1 Tage und den Abstand nach Mallorca auf 1,0 bis 1,3 Tage.

## Was sich beim Bauen geändert hat

- Zuerst habe ich nur Kombinationen derselben Airline verglichen. Kos hatte so 3 Tage mit Auswahl. Kunden vergleichen aber alle Airlines, und dann sind es 278.
- Zuerst habe ich Mallorca und Antalya im KI-Test zusammen gewertet. Eine Suche hat aber ein Ziel. Getrennt zeigt sich, dass die Abschnitte für Mallorca fast reichen.
- Rückflüge zwischen 0 und 3 Uhr habe ich erst gezählt wie alle anderen, dann weggelassen. Jetzt zählen sie zum Vortag. Aus Antalya starten drei von vier davon bis 0:30 Uhr. Das ist eine Annahme. Entscheidet stattdessen das Rufzeichen, liegt der Abstand für Antalya bei 0,6 statt 0,5 Tagen und der Anteil mit mindestens einem halben Tag bei 59 statt 48 Prozent. Bei Hinflügen zwischen 0 und 3 Uhr entscheidet das Rufzeichen, denn nach Antalya sind sie regulär.

## Grenzen

- Keine Angebotspreise. Ob bessere Flugzeiten schon heute mehr kosten, ist offen.
- Die Daten zeigen geflogene Zeiten, keinen Flugplan.
- Im August 2024 enthielten die Daten auf 18 verglichenen Strecken 51 bis 96 Prozent der offiziell gezählten Abflüge.
- Wünsche und Regeln hat Claude geschrieben. Die Regeln standen vor dem Test fest (Commit c12b8ca), kommen aber von derselben Seite wie die Uhrzeitfelder. Jedes Modell hat alle 40 Wünsche einmal übersetzt.
- Als getroffen gilt ein Wunsch ab einem F1-Wert von 0,8. Bei 0,7 steht es für Antalya 34 zu 37, bei 0,9 steht es 11 zu 30.
- Die Suchmaske nennt nur, wann ein Abschnitt beginnt. Abends ist hier bis 3 Uhr gerechnet, das ist für die Abschnitte die günstigere Lesart.
- Die Zahl sagt nichts über Schlaf. Nach Antalya liegt an 37 Prozent der Tage mit Auswahl ein Start zwischen 0 und 3 Uhr vorn. Die Liste zeigt kurze Nächte deshalb gesondert an.
- Nicht jedes Flugpaar gibt es für jedes Hotel. Für ein einzelnes Hotel dürfte der Abstand oft kleiner sein.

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
