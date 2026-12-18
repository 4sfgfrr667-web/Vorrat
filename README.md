# 🧺 Vorrat & Einkauf

Web-App für Vorrat, Haltbarkeit, Rezepte und Einkaufsliste. Läuft im Browser auf Laptop und Handy, lässt sich als App auf den Homescreen legen und synchronisiert über ein privates GitHub-Repo.

## Funktionen
- **Vorrat** mit Kaufdatum, Ablaufdatum, Frische-Balken und Ampel (dringend / bald / ok)
- **Kategorien mit Standard-Haltbarkeit** („zu“ und „offen“), pro Artikel überschreibbar
- **Angebrochen-Schalter**: z.B. Konserve 18 Monate → nach dem Öffnen 5 Tage
- **Rezepte** mit Zutaten; **Vorschläge**, die Sachen nutzen, die bald ablaufen
- **Portionen ×0,5 bis ×10**, Fehlendes landet auf der Liste (abzüglich Vorrat und dem, was schon draufsteht; Dosen/Stück werden aufgerundet)
- **„Gekocht“** zieht die Zutaten aus dem Vorrat ab (das Älteste zuerst)
- **Schnelleingabe** auf der Liste: „2 l Milch“, „Paprika 3“; neue Artikel bekommen eine geratene Kategorie
- **Abhaken → Einkaufswagen** 🛒, am Ende mit einem Tipp in den Vorrat
- **Kassenbon scannen** 🧾: Foto vom Bon → Positionen mit Preis werden erkannt, mit dem Wagen abgeglichen, neue Produkte angelegt (Texterkennung läuft im Browser, nichts wird hochgeladen)
- **Reste** 🍱 nach dem Kochen
- **Wochenplan** beim Herd: ✨ füllt automatisch, 🛒 kauft für die ganze Woche ein
- **Barcode-Scanner** (Open Food Facts), **Rezept aus Text** 📋, **Saisonkalender** 🌱
- **Mehrere Haushalte**, jeder als eigene Datei im Repo
- Funktioniert **offline**, Benachrichtigung einmal am Tag, wenn etwas weg muss

## Automatisch im Hintergrund
- **Nachkaufen:** Stammartikel (Haushaltssachen, alles 2× Gekaufte oder mit „↻ Immer mindestens da“) landen von selbst auf der Liste, wenn sie aus sind (↻).
- **Supermarkt-Reihenfolge:** Die Liste sortiert sich so, wie du beim Einkaufen abhakst.
- **Gemeinsam einkaufen:** Während die Liste offen ist, wird alle paar Sekunden synchronisiert. Hakt ihr beide dasselbe ab, bevor die Handys voneinander wissen, kommt auf beiden ein kurzer Hinweis.

## Einrichten (einmalig, ca. 10 Minuten)

Du brauchst **zwei Repos**:

| Repo | Sichtbarkeit | Inhalt |
|---|---|---|
| `vorrat` | öffentlich | dieser Code, wird per GitHub Pages zur Webseite |
| `vorrat-daten` | **privat** | deine Daten (`haushalte/*.json`) |

Das App-Repo muss öffentlich sein, weil GitHub Pages bei privaten Repos ein kostenpflichtiges Konto braucht. Im App-Repo liegen keine Daten.

1. **App-Repo** `vorrat` anlegen und alle Dateien aus diesem Ordner hochladen („Add file → Upload files“).
2. Dort: **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**. Nach ca. 1 Minute läuft die App unter `https://DEINNAME.github.io/vorrat/`.
3. **Daten-Repo** `vorrat-daten` als **privat** anlegen (ein leeres Repo mit README genügt).
4. **Token erstellen:** https://github.com/settings/personal-access-tokens/new
   - Repository access: *Only select repositories* → `vorrat-daten`
   - Permissions → Repository → **Contents: Read and write**
   - Ablauf zum Beispiel 1 Jahr
5. App öffnen → **Mehr → Sync → Verbinden** → Benutzername, `vorrat-daten`, Token eingeben.
6. **Am Handy:** die Seite öffnen → Teilen → „Zum Home-Bildschirm“ (iPhone) bzw. „App installieren“ (Android) → dort ebenfalls verbinden. Die Haushalte werden aus dem Repo geladen.

**Einen Haushalt mit anderen teilen (z. B. Partner/in):**
1. Erstelle in deinem GitHub-Account einen zweiten Token wie in Schritt 4 (nur `vorrat-daten`, Contents: Read and write). Die andere Person braucht keinen eigenen GitHub-Account. Ein Fine-grained Token aus *ihrem* Account käme nicht an dein Repo, auch nicht als Collaborator.
2. Auf ihrem Handy: ⚙️ → Sync über GitHub → Verbinden, mit deinem Benutzernamen, `vorrat-daten` und dem neuen Token.
3. Danach fragt die App, welchen Haushalt ihr gemeinsam nutzen wollt. Später geht das jederzeit über ⚙️ → Haushalte → **Gemeinsamen Haushalt öffnen**.

**Haushalt löschen** (⚙️ → Haushalte, gilt für den aktiven Haushalt):
- *Von diesem Gerät entfernen:* nur auf diesem Handy weg. Im Repo und auf anderen Handys bleibt er, zurückholen über „Gemeinsamen Haushalt öffnen“.
- *Ganz löschen:* Die Datei im Repo wird zur Lösch-Markierung. Andere Handys entfernen den Haushalt beim nächsten Öffnen von selbst (statt ihn wieder hochzuladen) und zeigen einen Hinweis. Im Commit-Verlauf des Repos bleibt der alte Stand erhalten.

Gleicher Name heißt nicht gleicher Haushalt: Jedes neue Gerät legt einen eigenen „Zuhause“ an. Bei gleichen Namen zeigt die App die Kennung in Klammern. Am besten gebt ihr dem gemeinsamen Haushalt einen eindeutigen Namen.

## Eigene Rezepte: `rezepte.json`
Die Datei `rezepte.json` liegt im App-Repo direkt neben `index.html`. Beim Öffnen liest die App sie ein:
- Neue Rezepte kommen automatisch dazu, auch die Zutaten als Artikel.
- Wenn du ein Rezept in der Datei änderst, wird es in der App aktualisiert.
- Rezepte, die du in der App gelöscht hast, kommen nicht zurück.

Ein Rezept sieht so aus (die Kategorie muss genau wie in der App heißen; Einheiten: Stk, g, kg, ml, l, Pkg, Dose, Becher, Glas, Flasche, Bund, EL, TL):
```json
{
  "id": "r-pilz-risotto",
  "name": "Pilz-Risotto",
  "emoji": "🍚",
  "portionen": 2,
  "zutaten": [
    { "name": "Risottoreis", "menge": 200, "einheit": "g", "kategorie": "Trockenwaren & Nudeln" }
  ],
  "zubereitung": "…"
}
```
Rezepte kannst du natürlich auch direkt in der App anlegen (Herd → „+ Neu“).

## Wie der Sync funktioniert
Jeder Haushalt ist eine JSON-Datei im Daten-Repo. Die App speichert alles sofort lokal und synchronisiert etwa 1,5 Sekunden nach jeder Änderung, beim Öffnen und jede Minute. Wenn zwei Geräte gleichzeitig etwas ändern, werden die Änderungen pro Eintrag zusammengeführt (die neueste gewinnt). Jede Änderung erscheint als Commit, damit hast du automatisch einen Verlauf und ein Backup.

## Weiterentwickeln
Es gibt kein Build-Tool, es sind nur `index.html`, `style.css` und `app.js`. Zum lokalen Testen: `python3 -m http.server`, dann http://localhost:8000 öffnen. Nach jeder Änderung an der App die `VERSION` in `sw.js` erhöhen, sonst kommt sie nicht auf den Handys an: Die App startet vom Gerät und lädt neue Versionen im Hintergrund (Ausnahme: `rezepte.json`).
