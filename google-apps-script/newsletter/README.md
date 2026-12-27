# Nieuwsbrief: Google Apps Script

Dit script verzorgt de nieuwsbrief van de website. Het draait in het Google-account van Ad, los van het contactformulier. De code in deze map is een kopie.

## Wat het doet

1. **Aanmelden**: iemand vult op de website een e-mailadres in. Het script controleert op spam (reCAPTCHA, verborgen veld, invultijd, maximum per uur) en stuurt een e-mail met een link.
2. **Bevestigen**: pas na een klik op die link én op de knop op de pagina is iemand abonnee. Niet bevestigde adressen worden na 7 dagen gewist.
3. **Nieuw verhaal**: elk uur leest het script de feed van de website (`/feed.xml`). Staat er een nieuw verhaal in, dan krijgen alle abonnees een e-mail met titel, afbeelding, korte tekst en link.
4. **Afmelden**: onder elke e-mail staat een afmeldlink. Na afmelden wordt het adres gewist.

De Sheet heeft twee tabbladen: *Abonnees* en *Verhalen* (met de status van elke verzending).

## Goed om te weten

- **Limiet**: een gewoon Gmail-account mag ongeveer 100 ontvangers per dag mailen, samen met het contactformulier. Het script houdt er 25 vrij en verdeelt een grotere verzending over meerdere dagen. Bij meer dan ongeveer 200 abonnees is een echte nieuwsbriefdienst een betere keuze.
- **Afzender**: de e-mails komen van het Gmail-adres van Ad.
- **Verhaal weghalen**: haal je een verhaal van de site terwijl het nog verstuurd wordt, dan stopt de verzending.
- **Per ongeluk online?** Zet in het tabblad *Verhalen* de status van `bezig` op `klaar`; dan wordt het niet (verder) verstuurd. Het script kijkt elk uur, dus je hebt gemiddeld een half uur de tijd.

## Eenmalig instellen

1. **Sheet**: maak in Google Drive een nieuwe Google Sheet, bijvoorbeeld *Nieuwsbrief website*. Gebruik niet de Sheet van het contactformulier.
2. **Script**: kies **Extensies > Apps Script**. Vervang `Code.gs` door [`Code.gs`](Code.gs) uit deze map. Zet bij **Projectinstellingen** het manifestbestand aan en vervang `appsscript.json` door [`appsscript.json`](appsscript.json).
3. **Publiceren**: **Implementeren > Nieuwe implementatie > Web-app**, *Uitvoeren als*: **Ik**, *Wie heeft toegang*: **Iedereen**. Kopieer de URL (eindigt op `/exec`).
4. **Scripteigenschappen** (**Projectinstellingen > Scripteigenschappen**):

   | Eigenschap | Waarde | Verplicht |
   |---|---|---|
   | `WEB_APP_URL` | de URL uit stap 3 | ja |
   | `FEED_URL` | `https://adgeerdink.nl/feed.xml` | ja |
   | `RECAPTCHA_SECRET` | dezelfde geheime sleutel als bij het contactformulier | ja |
   | `RECAPTCHA_MIN_SCORE` | standaard `0.5` | nee |
   | `MAX_PER_HOUR` | standaard `20` | nee |

5. **Starten**: voer in de editor de functie `setUp` uit en geef toestemming. Verhalen die al op de site staan, worden niet meer gemaild.
6. **Testen**: voer `sendTestEmails` uit. Je krijgt beide soorten e-mails zelf.
7. **Koppelen**: zet de URL uit stap 3 op GitHub in de repository-variabele `NEWSLETTER_ENDPOINT` (**Settings > Secrets and variables > Actions > Variables**) en start de publicatie opnieuw. Tot die tijd is het aanmeldblok op de website verborgen.

Code gewijzigd? Kies **Implementeren > Implementaties beheren > potlood > Nieuwe versie**, dan blijft de URL gelijk.

## Privacy

De Sheet bevat e-mailadressen. Deel hem niet, en verwijder op verzoek iemands regel in *Abonnees*.
