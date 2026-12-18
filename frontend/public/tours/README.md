# Tour definitions

A listing gets a custom 3D tour when a file named `<propertyId>.json` exists here
(for example `p1.json`). Without one, the tour shows the procedural **sample** apartment.

```jsonc
{
  "label": "Real 3D scan of a sample interior — not the listed property",
  "credit": {
    "title": "Living room scan",
    "author": "Author name",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
    "sourceUrl": "https://example.org/original-page"
  },
  // kind: "glb" (mesh scan / model) or "splat" (.ply, .spz, .splat, .ksplat)
  "source": {
    "kind": "splat",
    "url": "/assets/scans/living-room.spz",
    "position": [0, 0, 0],      // metres
    "rotation": [180, 0, 0],    // degrees (many splat captures are upside down)
    "scale": 1
  },
  // Invisible collision + minimap + room names. Same format as src/tour/floorplan.ts.
  "plan": {
    "width": 6, "depth": 5,
    "spawn": { "x": 3, "z": 4, "yaw": 0 },
    "rooms": [{ "id": "living", "name": "Living Room", "x1": 0, "z1": 0, "x2": 6, "z2": 5, "floor": "wood" }],
    "walls": [
      { "axis": "x", "fixed": 0, "from": 0, "to": 6 },
      { "axis": "x", "fixed": 5, "from": 0, "to": 6 },
      { "axis": "z", "fixed": 0, "from": 0, "to": 5 },
      { "axis": "z", "fixed": 6, "from": 0, "to": 5 }
    ]
  }
}
```

Every scan used must have a licence that allows reuse; record it in `/ASSET_CREDITS.md`.
