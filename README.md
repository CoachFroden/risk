# Nordhavn – Kampen om verden

Et selvstendig, mobiltilpasset turbasert strategispill for 2–6 spillere. Kartet viser et geografisk verdenskart med 42 egne spillregioner, seks verdensdeler, sjøforbindelser og hovedborger. Spillet har lokal modus og private spillrom med sekssifret kode.

## Kildekode

* `worker/index.js` – selvstendig Cloudflare Worker (inkl. klient, kart, grafikk og spillmotor).
* `drizzle/0000_rooms.sql` – database for spillrom.
* `map/natural-earth-110m.geojson` – Natural Earth Admin 0 Countries, 1:110m (public domain), forenklede egenskaper.
* `map/build-map.py` – genererer spillets originale regioner, grenser og naboer fra geografiske data via GDAL/OGR. 
* `map/world42.json` – generert kartdata.
* `scripts/embed-map.mjs` – innlemmer kartdata i worker-kilden.
* `tests/game.mjs` – tester spillrom, tilganger, synkronisering og turskifte.

## Test og bygg

```sh
node tests/game.mjs
npm run build
npm run validate
```

For å generere kartdata på nytt, installer Python 3 med GDAL/OGR, og kjør:

```sh
python3 map/build-map.py
node scripts/embed-map.mjs
```

## Hosting

Worker trenger en Cloudflare D1-database med binding `DB` og migrasjonen i `drizzle/`. For selvstendig Cloudflare-hosting kan `wrangler.toml.example` kopieres til `wrangler.toml`, og database-ID settes til egen database. Kjør migrasjonen før deploy. Det finnes ingen nøkler eller innloggingsopplysninger i denne kildekoden.

Ved bytte fra det tidligere fantasikartet må spillere opprette nye spillrom. Gamle rom blir ikke automatisk endret.

Geografisk grunnlag: [Natural Earth](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/), offentlig eiendom. Spillregioner og visuell utforming er originale og er ikke et offisielt kommersielt brettspillkart.

### Vercel (GitHub-import)

Repoet kan importeres direkte i Vercel. Byggkommandoen er `npm run build`, utmappen er `dist-vercel`, og `vercel.json` ruter spill-API til Vercel Functions. Ingen Cloudflare-konfigurasjonsfil kreves for denne byggingen.

For spillrom, koble en **privat Vercel Blob-store** til prosjektet under Storage (Vercel legger inn `BLOB_READ_WRITE_TOKEN` eller OIDC-konfigurasjon automatisk). Spillerdata lagres privat, og samtidige trekk beskyttes med ETag. Uten lagring fungerer lokal modus, men ikke spillrom på flere enheter.

Hobby-planens kvoter kan begrense antall lange flerspillerøkter; klienten sjekker bare spillrommet når det er nødvendig, omtrent hvert sjette sekund. Ved mye bruk anbefales en dedikert database.
