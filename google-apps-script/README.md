# Contactformulier: Google Apps Script

Dit script ontvangt de berichten van het contactformulier op de website, controleert ze op spam, stuurt ze door naar Ad en bewaart ze in een Google Sheet. De code in deze map is een kopie: het script zelf draait in het Google-account van Ad.

Gebaseerd op [dwyl/learn-to-send-email-via-google-script-html-no-server](https://github.com/dwyl/learn-to-send-email-via-google-script-html-no-server).

## Wat het doet

Bij elk bericht dat via de website binnenkomt:

1. **Controles**: reCAPTCHA v3, een verborgen 'honeypot'-veld, minimale invultijd, verplichte velden en maximale lengtes, en een maximum aantal berichten per uur.
2. **E-mail aan Ad**: van het Gmail-account waarin het script draait, aan het adres in `TO_ADDRESS`. *Reply-To* is het adres van de afzender: gewoon op **Beantwoorden** klikken stuurt het antwoord alleen naar de afzender. De knop *Beantwoord {naam}* in de e-mail doet hetzelfde.
3. **Bevestiging aan de afzender**: een korte bevestiging zonder kopie van het bericht, met de melding dat op reacties op die e-mail niet wordt gereageerd.
4. **Logboek**: elk bericht (ook geblokkeerde) komt als regel op het tabblad *Berichten* van de Sheet, met de reCAPTCHA-score en de status.

Het ontvangende e-mailadres en de geheime reCAPTCHA-sleutel staan als **Script Properties** in het script, niet in de code en niet op de website.

## Eenmalig instellen

### 1. reCAPTCHA-sleutels aanmaken

1. Ga met het Gmail-account van Ad naar <https://www.google.com/recaptcha/admin/create>.
2. Kies **reCAPTCHA v3** (score-gebaseerd), geef het een naam (bijv. *Website Ad Geerdink*) en voeg als domein `localhost` toe. Voeg het echte domein van de website toe zodra dat bekend is.
3. Google vraagt mogelijk om een Google Cloud-project; laat dat automatisch aanmaken.
4. Noteer de **sitesleutel** (openbaar, gaat in de website) en de **geheime sleutel** (geheim, gaat in het script).

### 2. Sheet en script aanmaken

1. Maak in Google Drive van Ad een nieuwe Google Sheet, bijv. *Contactformulier website*.
2. Kies in de Sheet **Extensies > Apps Script**.
3. Vervang de inhoud van `Code.gs` door de inhoud van [`Code.gs`](Code.gs) uit deze map.
4. Ga naar **Projectinstellingen** (tandwiel), vink **Manifestbestand appsscript.json weergeven in editor** aan, open `appsscript.json` in de editor en vervang de inhoud door [`appsscript.json`](appsscript.json).
5. Sla op.

### 3. Script Properties instellen

In **Projectinstellingen > Scripteigenschappen** (Script Properties):

| Eigenschap | Waarde | Verplicht |
|---|---|---|
| `TO_ADDRESS` | Het e-mailadres van Ad waarop hij de berichten wil ontvangen | ja |
| `RECAPTCHA_SECRET` | De geheime reCAPTCHA-sleutel uit stap 1 | ja |
| `RECAPTCHA_MIN_SCORE` | Minimale score 0.0–1.0 (standaard `0.5`; lager = soepeler) | nee |
| `MAX_PER_HOUR` | Maximum aantal berichten per uur (standaard `10`) | nee |

### 4. Testen in de editor

1. Kies bovenin de functie `checkSetup` en klik **Uitvoeren**. Google vraagt om toestemming; omdat het script niet door Google is gecontroleerd, verschijnt een waarschuwing: kies **Geavanceerd > Ga naar … (onveilig)** en sta het toe. Het script vraagt alleen om e-mail te *versturen* (niet om je mailbox te lezen), om deze ene Sheet te bewerken en om reCAPTCHA te controleren.
2. Bekijk het logboek: beide verplichte eigenschappen moeten op *ingesteld* staan.
3. Voer `sendTestEmails` uit. Er komen twee testmails binnen op `TO_ADDRESS`: het bericht zoals Ad het krijgt en de bevestiging zoals de afzender die krijgt. Controleer de opmaak en klik bij de eerste op **Beantwoorden**: het antwoord moet naar het afzenderadres gaan (in de test is dat `TO_ADDRESS` zelf).

### 5. Publiceren als web-app

1. Klik **Implementeren > Nieuwe implementatie**, kies type **Web-app**.
2. *Uitvoeren als*: **Ik**. *Wie heeft toegang*: **Iedereen**.
3. Klik **Implementeren** en kopieer de **URL van de web-app** (eindigt op `/exec`).

### 6. Koppelen aan de website

De website haalt de twee openbare waarden uit **repository-variabelen** op GitHub, niet uit de code:

1. Ga in de repository op GitHub naar **Settings > Secrets and variables > Actions > Variables**.
2. Voeg toe:

   | Variabele | Waarde |
   |---|---|
   | `CONTACT_FORM_ENDPOINT` | de URL van de web-app uit stap 5 (eindigt op `/exec`) |
   | `RECAPTCHA_SITE_KEY` | de sitesleutel uit stap 1 |

3. Start de publicatie opnieuw: **Actions > Deploy site to GitHub Pages > Run workflow**.

Beide waarden zijn openbaar (ze staan in de broncode van de gepubliceerde pagina, want de browser heeft ze nodig); het e-mailadres en de geheime sleutel staan alleen in de Script Properties.

Lokaal testen: kopieer `_config.local.example.yml` naar `_config.local.yml` en vul dezelfde twee waarden in.

## Later aanpassen

- **Code gewijzigd?** Plak de nieuwe `Code.gs` in de editor en kies **Implementeren > Implementaties beheren > bewerken (potlood) > Versie: Nieuwe versie > Implementeren**. De URL blijft dan hetzelfde.
- **Domein van de website bekend?** Voeg het toe aan de domeinen van de reCAPTCHA-sleutel.
- **Nieuwe web-app-URL?** Pas de variabele `CONTACT_FORM_ENDPOINT` op GitHub aan en publiceer opnieuw.
- **Te veel spam of terechte berichten geblokkeerd?** Pas `RECAPTCHA_MIN_SCORE` aan en bekijk de kolommen *reCAPTCHA-score* en *Status* in de Sheet.
- **Limieten**: een gewoon Gmail-account mag via Apps Script ongeveer 100 ontvangers per dag mailen. Elk bericht telt voor 2 (Ad en de bevestiging).

## Privacy

De Sheet bevat persoonsgegevens (naam, e-mailadres, telefoonnummer, bericht). Er is geen automatische verwijdering: verwijder oude regels zelf wanneer ze niet meer nodig zijn.
