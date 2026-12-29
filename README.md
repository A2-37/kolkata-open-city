# কলকাতা · Kolkata, an open city

**[Play it](https://kolkata-open-city.vercel.app)**

An open-world story game set in central Kolkata during Durga Puja. It runs in the browser, with no install and no account.

![Victoria Memorial](docs/victoria.jpg)

Haru Kaku's 1962 yellow taxi goes to the scrapyard after this Puja unless someone finds the money. You have five hundred rupees, his keys and six jobs, from Mahalaya morning to the immersion on Dashami.

## What is in it

- About 28,000 buildings and 5,300 streets, on their real footprints, from Kumortuli to Bhowanipore and across the river to Howrah
- Victoria Memorial, Howrah Bridge and Station, the GPO, Writers' Building, the High Court, Raj Bhavan, the Town Hall, the Indian Museum, St Paul's, St John's, St Andrew's, Nakhoda Mosque, New Market, Shaheed Minar, Princep Ghat, the Oberoi Grand and more. Each is modelled in code on its mapped footprint, and the best known were checked against photographs
- Six story missions, taxi fares, and twelve places to find
- Trams that run on the mapped tracks, which you can ride
- Lane markings, rounded kerbs, crossings, manholes and speed breakers. The car leans, dips and slides, and it feels a kerb
- Traffic that keeps left, crowds, a clock, rain and wet streets
- A city map where any point opens in Google Maps or Street View

|                                         |                                   |
| --------------------------------------- | --------------------------------- |
| ![Dalhousie Square](docs/dalhousie.jpg) | ![Howrah Bridge](docs/bridge.jpg) |
| ![Park Street](docs/park-street.jpg)    | ![The pandal](docs/pandal.jpg)    |

## Controls

| Key               |                                 |
| ----------------- | ------------------------------- |
| W A S D or arrows | Move and drive                  |
| F                 | Get in or out, ride a tram      |
| E                 | Talk                            |
| Space             | Handbrake                       |
| Shift             | Run                             |
| H, C, R           | Horn, camera, back to the road  |
| M                 | Map                             |
| Esc               | Pause, time of day, rain, sound |

On a phone, use the stick on the left and the buttons on the right. A laptop or desktop with its own graphics chip looks best. Add `?q=low`, `?q=mid` or `?q=high` to the address to choose the detail level yourself.

## Run it

```sh
npm install
npm run dev
```

`npm run build` writes the site to `dist`, which any static host can serve.

To rebuild the city from newer map data, run `sh tools/fetch-osm.sh`, then `npm run data`.

With the dev server on port 5178 (`npx vite --port 5178`), `node tools/play.mjs m1` has an autopilot play a mission, and `node tools/roads.mjs` lists any wall standing in a road. `node tools/walk.mjs` checks that left goes left, on keys and on touch.

## Credits

- Streets, buildings, water, parks and tram lines © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. `public/city.json` is derived from that data and is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
- The game does not contain Google map data. It links out to Google Maps and Street View.
- Inspired by [Jaipur, an open city](https://playjaipur.vercel.app/). This is a separate project with its own code, art and story, and has no connection to its makers.
- Built with [three.js](https://threejs.org), [postprocessing](https://github.com/pmndrs/postprocessing) and [N8AO](https://github.com/N8python/n8ao). Fonts: Galada, Baloo Da 2 and Hind Siliguri.
- All models, textures, sound and music are generated in code.

Most heights, all shopfronts and all people are invented. Do not use it to find your way around.
