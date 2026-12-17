# FestiveVerse

Run `npm ci` and `npm run dev -- --host 127.0.0.1`. Enter the village at http://127.0.0.1:5173/. Run `npm run build` for strict type checking and the production bundle. With the development server on port 5173 and Chrome installed, `npm test` runs a Playwright smoke test and saves viewport captures in /tmp.

## Exploring

Use WASD or arrows, Shift to run, Space to jump, drag to orbit, and scroll to zoom. E opens nearby information. Escape closes the panel. The book icon explains the map numbers. The map is north-up. The marker shows the avatar's direction independently of the camera.

The world runs locally. Chat, inventory rewards, multiplayer activities, and persistence are unavailable. No network service or AWS account is required.

## Asset provenance

- Robin is an original skinned mesh and animation set. Regenerate public/robin.glb with `node scripts/avatar.mjs`. The exporter uses Node's Blob implementation and Three.js. Each clothing panel is weighted to its controlling bone.
- Geometry, signage, particles, noise textures, lighting shaders, bell melody, and wind noise are generated locally. No models or textures were extracted from the reference.
- Mountains of Christmas, Alegreya, Fredoka and Manrope are bundled via Fontsource under the SIL Open Font License. Interface icons come from lucide-react. See the installed packages for license notices.

## World structure

The road and terrain functions, destinations and collision volumes are in src/world/layout.ts. Terrain and forest LOD are built in terrain.ts. Village geometry and signage are in village.ts. Explorer.tsx drives the loaded character, smoke and adaptive resolution. player.ts publishes the local pose and activity through Zustand. camera.ts maintains an independent orbit and tests sight lines against collision volumes. All distances are in world units, approximately metres.

## Winter landscape

The village sits on an island roughly 1.9 km across. Traversal ends at the visible shore. Two wooden bridges cross channels on the east and west roads. A winding inner route links Holly Market, Orchard Lane and Lantern Row. Seven destinations sit on a 240 m ring around the plaza. The 26 m fir is surrounded by timber cottages and the entrance is 59 m south of the plaza. Beyond the playable area, three separate noise-generated ranges extend to 8.14 km from the origin. The outer scenery is visual only.

Terrain tiles use one-, four- and eleven-metre spacing. Collision and footprint heights follow the two triangles in each walkable cell. Instanced evergreen cards use a locally generated alpha texture and switch detail with distance. The closest fir trees also use three-dimensional branches. The directional shadow map is static and concentrated on the village centre. Avatar contact shadows and lantern glow are approximations. Footprints reuse a pool of 96 decals.

### External materials

- [Snow 02](https://polyhaven.com/a/snow_02) from Poly Haven supplies the snow surface.
- [Wood Table 001](https://polyhaven.com/a/wood_table_001) from Poly Haven supplies the timber wall grain.
- Both sets use the original 1K JPEG diffuse, OpenGL normal and roughness maps under [CC0](https://polyhaven.com/license). The six files are stored in public/textures. JPEG reduces disk and transfer size. The maps decode to ordinary GPU textures.

The procedural scenery, shaders, boot print pattern and avatar source are in this repository. No reference-game models, imagery or code are shipped.

### Browser verification

Run `npm test` with Vite on port 5173. The script uses Chrome at a 1000 × 600 CSS viewport for the travel sample, evaluates animation-frame intervals, and checks routes using a 1 m grid. It also exercises the third-person camera, movement, terrain height, minimap translation, location prompts and graphics selectors. Set `VIEWS_ONLY=1` to capture just the landing page and compass views. Capture paths are under /tmp. Reference captures are in docs/views.


## Phase 4

The intro uses an original canvas illustration and animation based on the supplied screenshot. It uses the screenshot’s title and subtitle while keeping FestiveVerse as the application name. The percentage eases toward the asset loader progress. Browser installation depends on support for the web app manifest and installation prompt. There is no offline cache.

Click the sound caption to enable playback. Settings has independent Music and Wind & water volume sliders. All sounds are synthesized locally with Web Audio.

With Vite running on 127.0.0.1:5173, run these checks from the project root.

- `node scripts/check-camera.mjs` runs controller regression checks with Node 24+.
- `node scripts/orbit-browser.mjs` measures radius and FOV during two 30-second continuous rotations and exercises input and collision recovery in Chrome.
- `npm test` walks from the entrance to the plaza, crosses the east bridge, visits Frost Arena and tests the slopes. It checks both audio range endpoints and all graphics settings.
- `node scripts/phase4-views.mjs` captures the intro and additional viewpoints in docs/phase4. It moves the test avatar to the vicinity of each district and distant landscape in the test browser only, then walks forward with normal input. These screenshots do not demonstrate continuous travel between the test positions.
