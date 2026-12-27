# Lanternwake

A browser game: a lantern-night island with a planned city, forests, a farm village, a harbour, neighbours with their own relationships, land to build on, an eatery to run, and a many-floored zombie cave.
three.js and WebGL2, no build step. All models, textures, sounds and characters are made in code. Not part of the skills library.

Run: `python3 -m http.server -d games/lanternwake` and open http://localhost:8000

## Controls

| Where | Keys |
|---|---|
| Outside | WASD move, drag or Q/R look, C face forward, scroll or pinch zoom, E use (hold to go on gathering), click swing, Space jump (hold for higher), Shift dash, E pick up, hold click and let go to throw, B build on your land, 1 to 4 tools, 5 to 9 the five quick things, V gestures, Tab the book, Enter chat |
| The book | I bag, J journal, M map, N people, T skills, G companions, P friends, L worlds, K settings, O wardrobe, H how to play; the same key or Esc shuts it, arrows move |
| The Hollow | click swing (three-hit chain), Space jump, 1 to 4 abilities, 5 to 9 quick things, Shift dash, Tab next target, Esc the book |
| Indoors (first person) | WASD move, click for free look (Esc releases the mouse) or drag, E use, F open the doors, B decorate |
| Hotcakes | E pour, E flip each one, E stack, hold E to pour syrup |
| Touch | left thumb moves, right thumb looks, buttons for the rest; tap the tool to change it |
| Game controller | sticks move and look, A use, X swing, B dash, Y map, Start book, shoulder buttons change tool |

## The dogs and the long story

- Heidi (dachshund), Ketchup and Murphy (black labradors) keep a daily timetable worked out from the shared night clock, so friends see them in the same places. Let one sniff your hand to meet it, feed and pet it, and once it is close it walks with you, one dog at a time.
- "The Two Hundred and Seventh Lamp" is one story in ten short chapters. It starts at Shio's lighthouse after three customers served and three neighbours met. Progress is each player's own and is kept in the journal under Story.
- A few nights have something slightly wrong in them, at most two small events a night. `S.spook = false` turns all of them off and the story still works from start to end.

## The mornings (story spoilers live in the code, not here)

- `mourning.js`: from the second day on, travellers come to the island and can be met. Some mornings the bell rings early, the light is grey, and everybody stands in a ring by the great tree and talks about what happened. What you say is remembered, and it changes what follows. Progress is each player's own; friends hear the bell if they have come as far.
- It runs beside Nettle's story (`witch.js`) and ends with it. A player who ignores that story sees three mornings at most.
- `people.ring` gives each neighbour a place, `people.still` holds small talk and moves the talk camera close to whoever is speaking.
- `apron.js`: the first evening in the kitchen, taught by doing it. `S.apron` 0 to 9, 9 is done. The first guest orders the dish just learned and does not run out of patience.

## The cooking journey

- Fifteen dishes in five tiers. You start with three; the rest are taught by neighbours who like you, wait on a stump in a beautiful place (High Windmill, Bamboo Hot Spring, Old Row Orchard, Shepherd's Fire), or lie in the Gloamwood. The last one closes the long story.
- Every new dish is made by hand at its own place in the kitchen: pinch, pound, roll, pull, stir, turn, steam, bake. A good one counts as practice: 4 for bronze (easier timing), 14 for silver (a second portion), 32 for gold (your own garnish, better pay).
- Five kitchen tools from the smith, one at a time: knife, griddle, copper pot, steamer, stone oven. Each stands in the kitchen afterwards and opens dishes.
- Five stars. Feed enough guests and a special guest announces the evening: Tome, Captain Oda, Madam Plume, Old Goro, then the whole street. Serve the wish well and the star flies up to the counter. Each star changes the hall and the street front, and brings more guests.
- The recipe book lies on the counter. One next step stands in the journal, the ledger and the corner of the screen.

## The twelve lairs

- Every wild part of the island has one: a mouth in the rocks with two lamps, marked on the map. Behind it are three chambers of that place's own creature, a spring, and a hall where its ruler waits.
- A ruler has three attacks and a second set below half health, when the few that only watched join in. Beating it the first time gives a power kept for good and its statue under Trophies in the land builder.
- `lairdata.js` holds all of it as one table: door, light, floor, creature, ruler, both sets of attacks, gift. `lairs.js` is the door, the wake-up, the reward and the statue. `lairbeasts1.js` and `lairbeasts2.js` are the bodies. `cave.js` digs the ground from `LAIRMAP`.
- Level ids 800 and up: `800 + lair * 14 + strength - 1`. Strength grows with your level; with a friend inside, theirs counts. `level.lair` is the table entry, `level.woody` says the walls are trees (`level.wild` is the Gloamwood only).
- Attack shapes: `line` and `bolt` take `n` and `gap` for fans and crosses, `rain` takes `n`.

## The Gloamwood and the witch

- The Gloamwood is a dark wood west of the city, entered through an arch off the forest road. It uses the cave's combat with its own layout and foes, and gets darker towards the far end. Level ids: below 500 are Hollow floors, 500 and up the wood, 700 and up its heart.
- Ghost pepper, moon truffle and black honey grow only there. They stay in the player's own bag; a pinch on a finished dish at the serving counter multiplies its price by 3, 4 or 6. Falling in the wood loses half of that trip's picks.
- Nettle stands in the square and says there is a murderer on the island. `witch.js` holds that whole story (spoilers), which is each player's own.
- Saved fields: `wood`, `witch`, and `pepper, truffle, honey` at the end of the bag.

## Playing together

Works only as a Claude artifact that declares the `room` capability; anywhere else the game runs single-player. Friends must be signed in to Claude and invited from the artifact's Share menu by name; the platform does not connect visitors who only have the public link, signed in or not, so they play alone.
Each player publishes one small state object (4 KiB limit) and nothing is stored on a server. Saves stay local. Coins and bag belong to each player.

- Sharing: a player can share their land, a house and the restaurant with friends. Everyone who shares a place owns it, can edit it at the same time, and keeps a copy in their own save. Restaurant takings are split.

- Night and weather follow the longest-standing player. The night passes once everybody who is there has gone to bed.
- The Hollow: one shared layout per floor. The first player on a floor moves the zombies; if they leave, the next takes over. Everyone present is paid for each kill. Crystals and chests are per player.
- Kitchens: pans, board and mats are shared, using a version number per station. The owner's game runs the guests and the takings; a friend who serves keeps the tip.
- Land and rooms are sent in pieces only while a friend is looking at them.
- Neighbours, market spirits, stalls, shrines and gathering are shared while friends are together.
- Eggs, companions, treasure, rune chests and trades are per player. Friends see each other's companions.

## Your house

- Your land is a headland in the harbour bay (`LAND` in `ground.js`), reached by a lane off the coast road. What was the land in earlier versions is a meadow (`MEADOW`). Things on the land are stored relative to it.
- A new world starts on your land beside a small cottage with a mat and a chest. The house grows in six stages: small cottage, side room, porch, pantry, guest room, tower lamp. `homes.js` holds what each stage needs, its footprint and what it opens. Bring wood, stone and coins to the board next to it, do one other thing (meet neighbours, open the restaurant, earn stars, friendship, shrines), then sleep: the neighbours build it by morning.
- Stages: a parcel in the chest each morning; breakfast that helps all day; evening visitors on the porch and cushions for the dogs; a pantry that sends food to the restaurant and a garden that gives more; a guest; a lamp that can be seen from anywhere.
- The house is an item on the land (`home0` to `home5`), its room is `S.rooms[999999]`, the rest is `S.home`. `mendHome` gives older worlds a small cottage on free squares. It cannot be let or sold. Furniture stays where it was when the room grows.
- Sleeping together: with friends around, the night passes only when everybody is in bed (`bed.js`). Whoever waits sees for whom and can get up. Two fit in one bed, a visitor may use the bed of the host, and everybody wakes to the same hour and weather.

## Day and night

- One full day is 960 s of `S.time`. `sky.hour` runs 0 to 12 from 08:00, two clock hours each: day to 5.2, golden hour to 6.4, night to 11.2, then dawn. `sky.clock` is 0 to 24, `sky.late` the hours since 18:00, `sky.day` 0 to 1 daylight, `sky.dark` true when the lanterns burn. A new game starts at 08:00.
- The shadow light is the sun by day and the moon by night (`lightDir` in `sky.js`). `U.uDay`, `U.uLit` and `U.uCld` carry daylight, burning lanterns and cloud shadows to every material; lanterns light up one after another at dusk. In the Hollow and the Gloamwood `uDay` is always 0.
- `day.js` holds everything people do by the clock: where each neighbour is, who sleeps (01:00 to 06:30, except when the story needs them), and small talk that fits the light. `daylife.js` is butterflies, dragonflies and dandelion seeds in one draw call. `roomday.js` lets the sun in through the windows of a room.
- Festivals are open from the golden hour until the small hours. Eerie things, masks, bats, fireflies, fireworks and the letter bottle belong to the night.

## Wishes, festivals, the Hollow

- Every day has three small wishes, taken from the shared day number, shown under Journal, Today, where any one of them can be followed. A finished list earns a stamp; 2, 5, 9, 14 and 20 stamps give something lasting.
- Festivals come every third evening, starting on the second: goldfish scooping, lantern boats, ring toss, drums. Each is a game of about a minute at the booth in the square or on the pier.
- The Hollow: foes walk in packs and only two or three swing at once. Wardens block from the front (finish the chain, or get behind them), puffcaps burst. An elder guards each chest from floor 3 on. Most floors from 3 on have a mood read from the floor's seed (`MODS` in `foes.js`); every third has a spring.
- The oddlings are seven small foes that mix with the old packs from floor 1, in the Gloamwood and beside the creature of seven lairs (`also` in `lairdata.js`): Brollyhop (leaps, ring), Clodkin (burrows, wide cone), Briarball (rolls, long line), Simmerling (steam, narrow cone), Sourwick (three bolts), Wardmoth (five lines, stand between them), Grumbell (large slow ring). `oddways.js` has numbers, packs and movement, `oddlings.js` the bodies, each drawn twice: near and light. `gang` swaps them in with dice of their own after the floor is laid, and extra ones stand at the end of the roster, so a friend with an older version still shares the same floor.
- The purse grows with every kill, faster the more floors one trip has seen. Climbing out pays it; falling loses it.
- Saved fields added for this: `wish, stamps, fest, odd, uggs, purse`, and `look.uggs` as the last entry of the look data.

## Small shops

- Thirteen shops stand around the island and a night wagon comes at 20:00, somewhere else every night. Each has a keeper, hours, a temper and something nobody else sells. One box has no keeper: pay what is fair, more, or later.
- Stock, prices and the one thing a keeper wants badly today come from the shared day number (`stock`, `wants`, `pitchOf` in `shops.js`), so friends see the same counter; what each one buys is their own. A shop never buys what it sells for more than it asks.
- At the counter: arrows or 1 to 9 choose, E or Enter takes, Q turns to selling, Esc leaves.
- Three errands go from one keeper to another. Each leaves something that can be seen afterwards and a small daily gift.
- Keepers are modelled when somebody first comes near, one at a time. A shop is one model and one draw call through `herd.js`, under 9 000 triangles.
- `openShops` runs last in `world.js`: it clears the pitch and the trees in front of it, levels the ground and lays the path. Keep a new shop 8 m from a signpost and off the road.
- Saved field: `shop` (`freshShop`, `mendShops`). Dyes from the tailor are appended to the colour list in `look.js`, since friends are sent colours, not places in the list.

## The interface

- Two materials. Paper is for reading (the book, letters, shops, talking), indigo cloth lies over the world (clock, bar, objective, prompt, news). Vermilion is the one thing to press, brass is what is chosen. All styles are in `index.html` under THE KIT; the variables at the top hold colours, type and spacing. Text is never under 14 px and moves take under 180 ms.
- `openPanel(title, html, wire)` opens a page. The title decides whether it is a page of the book (see `TABS` in `book.js`) or a single sheet.
- One objective at a time: `quests.js` holds everything there is to do and which one is followed. Give a new story step a goal position and it gets its marker in the world, at the edge of the screen and on the small map.
- A prompt is `[words, action, true when it can be held]`. `hud.js` finds the thing the words are about and puts them beside it.
- `titled`, `early`, `talking`, `reading`, `building`, `scenic`, `festive`, `fight`, `inside` on `body` decide what is out of the way.
- Saved fields: `bar, tool, intro, track, who, mark`.

## Files in `js/`

- `main.js` rules, input, camera, frame loop. `hud.js` news, bar, prompts, marker. `book.js` the book and its keys, `pages.js` bag, people and worlds, `wares.js` what things are for. `quests.js` what to do next, `first.js` the first minutes, `title.js` the first screen, `pad.js` game controllers, `type.js` the two typefaces (SIL Open Font License). `gfx.js` renderer, materials, baked light field, post. `tex.js` generated textures.
- `world.js`, `build.js`, `flora.js`, `spots.js`, `sky.js` the island, buildings, plants, scenic places, weather.
- `herd.js` every still thing on the island in one shared draw list per kind: distance copies, view and shadow picking, kept shadows. `mood.js` air, light and mist per place, and `world.mood.eerie(amount, x, z, radius)`. `life.js` petals, steam, moths, fireflies, fish and birds. `guide.js` the words of How to play.
- `weight.js` the body: ground underfoot, slopes, jump and landing, swimming, in steps of a 120th of a second. `ramble.js` what it climbs, hops over and walks round.
- `bodies.js` the solver for things that roll, tumble and float; `toys.js` where they lie, and lifting, aiming and throwing them.
- `labor.js` chopping and mining blow by blow, trees that shiver and fall, and the small push to the camera. `litter.js` leaves, chips, drops, clods and footprints in one draw call.
- `bend.js` the square of springs round the player that grass, bushes, curtains and lanterns lean with.
- `speed.js` distance levels, frame pacing and automatic picture quality. `step.js` walking and sliding round things.
- `throng.js` the townsfolk: how many live where, small companies that walk and talk together, three distance copies and shared shadows. `whittle.js` thins a sculpted figure to a given number of triangles, `near.js` short lists of what is close by, so that nothing searches the whole island every step.
- `cast.js` draws everybody: the traveller of the dusk picture, bound to the bones, and everyone else cut from the same pattern (trunk, cloak, coat, scarf, hair, face), each surface with a colour for light and one for shade. `body.js` keeps the animal heads, the hats, the small things worn and held, and the older sculpted body that the dead still use, `spirits.js` the ghost, the dead and the wardens, `sculpt.js` the shapes underneath. `rig.js` seventeen bones, the gaits and every pose, worked out per body each frame and written to one small texture that the crowd shader reads. `chars.js` the town's looks, gestures and the crowds that draw them, `look.js` the wardrobe. `people.js`, `folk.js` neighbours and dialogue.
- `hounds.js`, `dogs.js` the three dogs: models and movement; timetable, friendship, small scenes.
- `story.js` every word and step of the long story, `tale.js` runs it. `eerie.js` the small wrong things. `evening.js` what townspeople do together, rain, going home, what they remember of last night, placed sounds.
- `inside.js` interiors, cooking, guests, the business and decorating. `decor.js` furniture and rooms. `food.js` dishes and the kitchen. `syrup.js` the viscous syrup simulation and hotcakes.
- `cookery.js` facts and sums of the cooking journey (dishes, tools, stars, practice, next step, mender, `cookery` for other files, `SOLD` for shops). `stove.js` the hand steps. `kitchenware.js` tools, stars and props. `plates.js` dish models. `starnight.js` star evenings. `cookbook.js` lessons, pages, recipe book, board. `frontage.js` the eatery from the street.
- `shops.js` counters, keepers, errands and what the goods do. `shopdata.js` every word and price. `shopfronts.js` the models and where they stand, `shopkit.js` the parts they are made of, `marks.js` the drawn signs, `goods.js` icons, lantern papers and dyes.
- `night.js` tonight's three wishes, stamps and gifts. `fest.js` the four festival nights and their games. `odd.js`, `curios.js`, `uggs.js` ten hidden oddities and their models. `places.js` where the booth, the boots and the rest stand.
- `trip.js` one trip into the Hollow: the purse and the spring. `feel.js` speed, arcs, skids and dash, which prompt wins, holding E to gather.
- `map.js` the small and large map. `gloam.js` the wood: gate, foraging, losses. `wood.js` its models and theme. `rare.js` the three ingredients. `witch.js` Nettle's story.
- `lands.js` the whole country as plain numbers: 480 x 480 m, regions, roads, brooks, pools, 21 bridges, islands, and a half-metre grid of the distance to the nearest road. `ground.js` turns that into heights, tiles and walls. `regions.js` plants and settles everything outside the old island, with models from `farwares.js`, moods from `farmood.js` and spans from `bridges.js`. New things to gather go to the end of `world.nodes`.
- `turf.js` the ground sheet in 40 m squares, `meadow.js` grass that grows round the player from a small pool of patches. Far squares, patches, houses and people leave the scene until somebody comes near.
- `travel.js` waystones, signposts, the clouds over unwalked country, and what the far quiet places do. Saved as `S.ways`, `S.fog`, `S.spotN`; `mendTravel` fills them in for older worlds. `mendLand` in `land.js` lays an old 22 x 22 plot out on the 52 x 30 one.
- `homes.js` the six stages in numbers, `homegeo.js` how they look outside, `homelife.js` living there: building site, morning, porch, pantry, lamp. `homesite.js` the pile and scaffolding, `homeroom.js` how a room grows, `homeware.js`, `homewalls.js` the furniture that comes with it, `outlook.js` the view through its windows and door, `bed.js` going to bed together.
- `signs.js` signposts at the forks and city gates: it follows the roads in `lands.js` to say which way each place lies.
- `net.js` playing together: who is here, chat, shared night and weather, co-op cave, visiting land, homes and kitchens.
- `share.js` places owned together and how two edits are merged.
- `arms.js` the nine weapons: numbers, shapes, icons, and joining one to a body so it costs no extra draw. `moves.js` how each is swung and held. `brawl.js` whom it reaches and the light it makes. `armory.js` finding, forging, choosing. A new weapon is an entry in `ARMS`, a shape, a move, a `SHOW` and a sound in `sfx.arm`; append it at the end, its place in the list is what friends are sent.
- `fight.js` swings, abilities, targets, levels. `foes.js` enemy types and attack shapes. `decals.js` every combat shape in one draw call.
- `eggs.js` nests, hearth, hatching, companions, treasure. `critters.js` the twelve eggs and creatures. `vault.js` rune floors and vents. `trades.js` ranks.
- `land.js` building outside. `cave.js` the Hollow. `fx.js`, `icons.js`, `mb.js` particles and water, icons, mesh building.
- Sound: `audio.js` is all the rest of the game needs to know (`sfx.*`, `air`, `setScene`, `chirp`, `from(x, z, f)`, `fry`). Behind it: `sound.js` the desk (faders, distance, limiter, at most 24 voices, every effect worked out once and kept), `band.js` instruments (their pitches are made by a helper thread, `tuner.js`), `score.js` the tunes and who plays them when, `airs.js` wind, rain, sea, birds, people, the pan, `noises.js` every small sound, `babble.js` talk. `earshot.js` decides what is heard where you stand. A new effect is one `def(name, loudness, seconds, takes, room, recipe)`: its loudness is measured and set for you. The save keeps `vol: { music, air, fx }`.
