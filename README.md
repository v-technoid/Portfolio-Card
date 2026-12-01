# Vishnuppriyan PL, pick your ride portfolio (v4)

A 3D portfolio built with Three.js. Visitors choose a street bike, a city car or a sports car in a garage, then scroll to drive through the story. Scrolling back up puts the vehicle in reverse.

## Run it

```bash
npm install
npm run dev
npm run build   # output in dist/, deploy to Netlify or Vercel
```

## What is where

* Page text, links and the contact form: `index.html`
* Camera path and how far the vehicle drives per section: `KEYS` in `src/main.ts`
* Text on signs, gantries, road words and project posters: `signText`, `gantryText`, `words`, `posters` in `src/main.ts`
* Garage (studio, turntable, lights): `src/scene/showroom.ts`
* City car and traffic cars (shaped in code): `src/scene/loft.ts`
* Street bike and rider: `src/scene/bike.ts`
* Sports car model setup: `src/scene/heroModel.ts`
* Road, city, project carousel: `src/scene/world.ts`
* Sign, poster and dashboard artwork: `src/scene/textures.ts`
* All sound (made in the browser, no audio files): `src/audio.ts`
* Colours and fonts: top of `src/style.css`

## Quality and lite mode

The site guesses whether a device is slow (narrow screen or 4 or fewer processor cores) and uses a lighter version: fewer cars and buildings, lower resolution, and a plain floor in the garage instead of the mirror floor. Visitors can switch this themselves with the "Lite mode" button in the top right of the garage; the choice is remembered.

For testing, add `?hq` to the address to force the full version or `?lite` to force the light one.

## Sound

Sound starts only when the visitor picks "Drive with sound". Each vehicle has its own engine voice, plus road noise, cars passing, a reverse beeper and small clicks. The speaker button in the bottom bar turns it on and off.

## Contact form

The form sends through EmailJS with the keys from your old site (`service_1o7g70h`, `template_d5mpuc2`). Check that the EmailJS template still points to the inbox you want. Keys are in `src/main.ts`.

## Résumé

`public/Vishnuppriyan_PL_Resume.pdf` is linked from the contact section. It includes your phone number, so swap the file if you would rather not publish that.

## Sports car credit

"Car Concept" by Eric Chadwick (Darmstadt Graphics Group) for the Khronos Group, CC BY 4.0, based on a public domain model by Unity Fan. Modified: logos removed, repaintable body, Indian number plate, custom dashboard display. Keep the credit line in the contact section and `public/models/HERO-CAR-LICENSE.md`.
