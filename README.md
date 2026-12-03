# 123 Home Visualizer

An offline desktop editor for kitchen and interior design. The starter project, Oak & Olive Kitchen, contains editable cabinets, a range, an island, and stools.

## Install on Windows

The Windows x64 installer includes the desktop runtime, editor, and model library for offline use. [Download the Windows installer](https://github.com/hritoslokeroy/123-Home-Paints-Software/releases/latest)

Run the downloaded setup program, choose an installation folder, and open **123 Home Visualizer** from the Start menu or desktop shortcut. If the graphics driver cannot open the viewport, select **Restart with software 3D** from the viewport message.

The current build is unsigned, so Windows may display an unknown publisher prompt. The app stores its project library and render gallery under `%APPDATA%\123 Home Visualizer` for the current Windows account.

## Design, render, and export

1. Choose a model from the library or on the canvas. Press **F** to focus the viewport on the selected model and **Ctrl+C** to duplicate it. In **Move**, drag red **X** to move sideways, green **Y** to change elevation, or blue **Z** to move along the room's depth axis. Drag the model itself for free movement across the floor. Use the **Inspector** to set exact dimensions, placement, finish, and board thickness.
2. Use **Rotate model** and drag the ring to turn the selected model around its vertical axis. Press **Space** or choose **45°** in the Inspector to turn it by 45°. Snap uses 50 mm increments for movement and 15° increments when dragging the rotation ring.
3. Switch between the **2D** floor plan and the **3D** perspective view. As you orbit in 3D, walls between the camera and the room hide automatically. Choose **Render** for the current camera or an interior angle, then save the result as a PNG.
4. Select a cabinet and choose **Open cabinet** to swing its doors or pull out its drawers. The **Focus cabinet** crosshair brings it closer. Click an individual part in the viewport or choose it from the **Cabinet part** list. Drag it with **Move**, use the colored X, Y, and Z arrows, or enter offsets in the Inspector. Press **Delete** or choose **Delete part** to remove it. **Edit parts** works on closed cabinets and open shelving. Use **Done editing** to return to moving the whole cabinet.
5. Open **Cut list** to review the panel schedule and export a CSV. Deleting a board removes it from the schedule. Verify joinery, hardware, edge banding, cutouts, and site dimensions before fabrication.

Cabinet doors and drawer fascias are flat panels. Base units, islands, sideboards, and lower pantry doors use aluminium G-profile handles fitted along the top edge of each front.

Projects save automatically on the computer. From **My projects**, choose **Export current project** to save a `.123hv` file and **Open project file** to open it. Use the same steps to transfer a design from the browser edition. Save any renders you want to transfer as PNGs.

## CPU rendering

The offline renderer uses up to two CPU workers for soft shadows, indirect light, and material reflections. Select **Interior** for an eye-level image with straight verticals. **Architectural** lighting adds recessed ceiling lights where room height allows, warm cove lighting where cabinets leave enough clearance, and task lights under wall cabinets and shelves. **Daylight** and **Soft evening** are also available.

| Preset | Default size | When to use it |
| --- | --- | --- |
| Draft | 640 × 400 | Check the camera angle and lighting on an older PC |
| Balanced | 960 × 600 | Render a finished image on a slower processor |
| Photographic | 800 × 500 | Capture more bounced light, finer reflections, and softer highlights |

Start with Draft on a third- or fourth-generation Core i3. Choose 640 × 400 in **Image resolution** to reduce Photographic render time, or pick a larger size and allow more time. Render time varies with the camera, resolution, geometry, and processor. The CPU renderer can generate a PNG while the viewport is unavailable. Use **Cancel render** to stop a render in progress.

## Build from source

Use Node.js 22.12 or later. Building for the first time fetches the development dependencies and packaging tools.

```sh
npm ci
npm run desktop
npm test
npm run package:win
```

`npm run desktop` builds and opens the app in Electron. `npm run package:win` builds the full Windows x64 NSIS installer in `release/`. The build runs on Windows, or on Linux x64 with Wine and a graphical display (including Xvfb). `npm run dev` starts the browser edition for UI development.
