# Lanternwake

A browser game: a lantern-night island with a planned city, forests, a farm village, a harbour, neighbours with their own relationships, land to build on, an eatery to run, and a many-floored zombie cave.
three.js and WebGL2, no build step. All models, textures, sounds and characters are made in code. Not part of the skills library.

Run: `python3 -m http.server -d games/lanternwake` and open http://localhost:8000

## Controls

| Where | Keys |
|---|---|
| Outside | WASD move, drag or Q/R look, scroll zoom, E use, Space swing, Shift dash, B build on your land, O wardrobe, 1 to 6 gestures, J journal, M map, P friends, Enter chat |
| Indoors (first person) | WASD move, click for free look (Esc releases the mouse) or drag, E use, F open the doors, B decorate |
| Hotcakes | E pour, E flip each one, E stack, hold E to pour syrup |
| Touch | left thumb moves, right thumb looks, buttons for the rest |

## Playing together

Works only as a Claude artifact that declares the `room` capability; anywhere else the game runs single-player. Friends must be signed in to Claude and invited from the artifact's Share menu.
Each player publishes one small state object (4 KiB limit) and nothing is stored on a server. Saves stay local: coins, bag, land and rooms belong to each player.

- Night and weather follow the longest-standing player. Whoever sleeps moves the night on for everyone.
- The Hollow: one shared layout per floor. The first player on a floor moves the zombies; if they leave, the next takes over. Everyone present is paid for each kill. Crystals and chests are per player.
- Kitchens: pans, board and mats are shared, using a version number per station. The owner's game runs the guests and the takings; a friend who serves keeps the tip.
- Land and rooms are sent in pieces only while a friend is looking at them.
- Neighbours, market spirits, stalls, shrines and gathering are separate for each player.

## Files in `js/`

- `main.js` rules, input, HUD, camera, frame loop. `gfx.js` renderer, materials, baked light field, post. `tex.js` generated textures.
- `world.js`, `build.js`, `flora.js`, `spots.js`, `sky.js` the island, buildings, plants, scenic places, weather.
- `chars.js`, `sculpt.js`, `look.js` sculpted characters and the wardrobe. `people.js`, `folk.js` neighbours and dialogue.
- `inside.js` interiors, cooking, guests, the business and decorating. `decor.js` furniture and rooms. `food.js` dishes and the kitchen. `syrup.js` the viscous syrup simulation and hotcakes.
- `net.js` playing together: who is here, chat, shared night and weather, co-op cave, visiting land, homes and kitchens.
- `land.js` building outside. `cave.js` the Hollow. `fx.js`, `audio.js`, `icons.js`, `mb.js` particles and water, sound, icons, mesh building.
