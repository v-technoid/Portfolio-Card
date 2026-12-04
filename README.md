# Vishnuppriyan PL, free roam portfolio

A 3D portfolio built with Three.js. Visitors choose a street bike, a city car or a sports car in a garage, then drive freely around a small city. Each glowing ring is one part of the story: drive into it and its card opens. A Quick view button shows everything on one page for anyone who would rather read.

## Run it

```bash
npm install
npm run dev
npm run build   # output in dist/, deploy to Vercel or Netlify
```

## Controls

* Keyboard: WASD or arrow keys to drive, Space to brake, H horn, C camera, M big map, R back to the start, ? help
* Touch: joystick on the right, horn button, tap a dot on the map to set it as your destination

## What is where

* Page text, cards, links and the contact form: `index.html` (each card has a `data-stop` that matches a stop in the city)
* City layout, stops, signs, buildings, skill tokens, day and night: `src/game/city.ts`
* Driving feel (speed, turning, collisions) for each vehicle: `TUNES` in `src/game/drive.ts`
* Keyboard and joystick: `src/game/input.ts`
* Map in the corner: `src/game/minimap.ts`
* Game loop, cameras, traffic, panels, progress: `src/main.ts`
* Garage (studio, turntable, lights): `src/scene/showroom.ts`
* City car and traffic cars (shaped in code): `src/scene/loft.ts`
* Street bike and rider: `src/scene/bike.ts`
* Sports car model setup: `src/scene/heroModel.ts`
* Sign, poster and dashboard artwork: `src/scene/textures.ts`
* All sound (made in the browser, no audio files): `src/audio.ts`
* Colours and fonts: top of `src/style.css`

## Quality and lite mode

The site guesses whether a device is slow (narrow screen or 4 or fewer processor cores) and uses a lighter version with fewer cars and effects. Visitors can switch this with the "Lite mode" button in the garage, and the choice is remembered. Add `?hq` or `?lite` to the address to force either version.

## Credits

Sports car: [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept), see `public/models/HERO-CAR-LICENSE.md`.
