# Muscle map (prototype)

A 3D mannequin with the muscle groups painted on, for showing which groups a session trained (and later for illustrating exercises). Prototype only: nothing here is used by the app yet.

- The body is MakeHuman's base mesh shaped as a young male with extra muscle, rigged with its default skeleton. All MakeHuman assets are CC0; they are downloaded, not committed.
- The muscles are a texture (`muscles.png`): red channel = group id, green = coverage. The 19 groups match the ones the app derives from Fartlek's movement patterns (`src/shared/gym.ts`).
- `prototype/index.html` shows it with three.js: trained groups glow, a scan lights them up when you switch session, tap a muscle to name it.

## Build

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
./fetch_assets.sh
mkdir -p build
.venv/bin/python male.py assets assets build/male.npy 0.6      # last number: extra muscle, 0–1
.venv/bin/python bake.py assets build 2048 build/male.npy       # writes build/mh.json and build/muscles.png
.venv/bin/python preview.py assets build build/map.png          # the 2D map over the body's outline
cp build/mh.json build/muscles.png prototype/                   # then serve prototype/ over http
```

## Changing the muscles

Edit `FRONT`, `BACK`, `FRONT_SKIN` and `BACK_SKIN` in `bake.py`. Coordinates are decimetres of the model, front view with +x on the body's left, back view with +x on the body's right; every shape is mirrored. `SEAM_GROUP` and `SEAM_IN` set the width of the seams between groups and of the lines inside a group.

The map is projected from the front and the back, so edges are straight-ish. Painting the texture directly on the model in Blender (Texture Paint, same UV map) gives the most anatomical shapes; the page reads any `muscles.png` in the same format.

## Blender

`blender/build_blend.py` builds `blender/muscle-map.blend`: the shaped body with a colour-per-group version of the muscle texture (paintable in Texture Paint) and MakeHuman's default skeleton with skin weights, ready to pose. Run the build steps above first, then:

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --python blender/build_blend.py
```

The `.blend` and the paint image are generated and not committed. Exporting a painted texture back to `muscles.png` (R = group id, G = coverage) is not done yet.
