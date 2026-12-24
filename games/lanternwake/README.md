# Lanternwake

A browser game: a lantern-night island with a planned city, forests, a farm village, a harbour, neighbours with their own relationships, land to build on, an eatery to run, and a many-floored zombie cave.
three.js and WebGL2, no build step. All models, textures, sounds and characters are made in code. Not part of the skills library.

Run: `python3 -m http.server -d games/lanternwake` and open http://localhost:8000

## Controls

| Where | Keys |
|---|---|
| Outside | WASD move, drag or Q/R look, scroll zoom, E use, Space swing, Shift dash, B build on your land, O wardrobe, 1 to 6 gestures, J journal, M map |
| Indoors (first person) | WASD move, click for free look (Esc releases the mouse) or drag, E use, F open the doors, B decorate |
| Hotcakes | E pour, E flip each one, E stack, hold E to pour syrup |
| Touch | left thumb moves, right thumb looks, buttons for the rest |

## Files in `js/`

- `main.js` rules, input, HUD, camera, frame loop. `gfx.js` renderer, materials, baked light field, post. `tex.js` generated textures.
- `world.js`, `build.js`, `flora.js`, `spots.js`, `sky.js` the island, buildings, plants, scenic places, weather.
- `chars.js`, `sculpt.js`, `look.js` sculpted characters and the wardrobe. `people.js`, `folk.js` neighbours and dialogue.
- `inside.js` interiors, cooking, guests, the business and decorating. `decor.js` furniture and rooms. `food.js` dishes and the kitchen. `syrup.js` the viscous syrup simulation and hotcakes.
- `land.js` building outside. `cave.js` the Hollow. `fx.js`, `audio.js`, `icons.js`, `mb.js` particles and water, sound, icons, mesh building.
