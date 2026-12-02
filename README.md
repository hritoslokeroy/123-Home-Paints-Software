# 123 Home Visualizer

An offline desktop editor for kitchen and interior design. The starter project, Oak & Olive Kitchen, contains editable cabinets, a range, an island, and stools.

## Install on Windows

The Windows x64 installer includes the desktop runtime, editor, and model library for offline use. [Download the Windows installer](https://github.com/hritoslokeroy/123-Home-Paints-Software/releases/latest)

Run the downloaded setup program, choose an installation folder, and open **123 Home Visualizer** from the Start menu or desktop shortcut. The 3D viewport needs WebGL 2 support from your graphics drivers.

The current build is unsigned, so Windows may display an unknown publisher prompt. The app stores its project library and render gallery under `%APPDATA%\123 Home Visualizer` for the current Windows account.

## Design, render, and export

1. Choose a model from the library or on the canvas. Use **Move** to drag it along the floor and the **Inspector** for exact dimensions, placement, rotation, finish, and board thickness. Use the **Room** tab to set room dimensions and flooring.
2. Switch between the **2D** floor plan and the **3D** workspace. Choose **Render** to capture the viewport or an interior camera angle, then save the result as a PNG.
3. Open **Cut list** to review the panel schedule and export a CSV. Verify joinery, hardware, edge banding, cutouts, and site dimensions before fabrication.

Projects save automatically on the computer. From **My projects**, choose **Export current project** to save a `.123hv` file and **Open project file** to open it. Use the same steps to transfer a design from the browser edition. Save any renders you want to transfer as PNGs.

## Build from source

Use Node.js 22.12 or later. Building for the first time fetches the development dependencies and packaging tools.

```sh
npm ci
npm run desktop
npm test
npm run package:win
```

`npm run desktop` builds and opens the app in Electron. `npm run package:win` builds the full Windows x64 NSIS installer in `release/`. The build runs on Windows, or on Linux x64 with Wine and a graphical display (including Xvfb). `npm run dev` starts the browser edition for UI development.
