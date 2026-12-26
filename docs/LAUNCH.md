# ForceGraph TSL · Motion studies

## Local screening

After locked setup, run `pnpm run showcase`. Open the printed Films address. Use the timeline to inspect a frame, drag to orbit and scroll or pinch to zoom. Choose Info for keyboard-accessible targets and the live draw count. Open Source to inspect the current scene. Use **Films** to jump between studies or open the original gallery.

The [poster](../examples/showcase/films/stills/poster.webp) and all eight previews come from synthetic browser scenes. The two local H.264 videos run 27 seconds at 30 frames per second. Choose the landscape cut for desktop or the portrait cut for a phone. Both are silent. They use deterministic frame sampling, so the playback rate describes the edit. Refer to the [benchmark report](BENCHMARKS.md) for measured rendering performance.

## Film guide

| Scene | Try this | Source |
| --- | --- | --- |
| Night Shift | Close another crossing and watch the express tracks rise | [Rail paths](../examples/showcase/films/night-shift.js) |
| Glass Foundry | Pin a rotor, then test a cycle after the layers form | [Ranks and cycle feedback](../examples/showcase/films/glass-foundry.js) |
| Tidal Archive | Scrub the years and select one family | [Citation growth](../examples/showcase/films/tidal-archive.js) |
| Solar Weather | Launch a flare and pick a station to see its delay | [Signal timing](../examples/showcase/films/solar-weather.js) |
| Switchboard | Pick several stations to keep their calls lit | [Parallel links and loops](../examples/showcase/films/switchboard.js) |
| Field Notes | Choose a butterfly and inspect the wing pattern | [Hinged illustrations](../examples/showcase/films/field-notes.js) |
| Paper City | Select a district and flatten the map | [Districts and extrusion](../examples/showcase/films/paper-city.js) |
| Crowd Test | Load 50k nodes, drag a hub and check Info | [Dense geometry](../examples/showcase/films/crowd-test.js) |

## X launch draft

> Close a bridge and watch a city reroute in 3D. Scrub through 45 years of research. Fly into a solar flare.
>
> Eight interactive films, one graph library.
>
> Every scene comes with source. Try it on your phone or desktop.
>
> https://shoozes.github.io/tsl-smooth-graph-alpha/

The link uses a [Night Shift preview](../examples/showcase/films/stills/night-shift-card.jpg) captured in Chromium at 5.4 seconds with the controls hidden. You can also attach the portrait film.

## Follow-up draft

> 50,000 nodes. 150,000 links. Two graph draws.
>
> The fixed-position camera sweep took 16.7 ms per frame at the median on our RTX 4090. Running a live 3D solver step each frame took 221.4 ms.
>
> Same data, different jobs. We measured both.

Attach the benchmark report or link to it once hosted. See the [React migration guide](MIGRATION.md) for a developer follow-up.

## Accessible description

A copper train line splits into two glowing arcs around a failed bridge. The scene cuts to a star, a ring of calls, a flock of butterflies, a coral-shaped citation tree, glass rotors and a paper city. A cloud of 50,000 nodes turns in space. Another crossing closes as the city returns.
