# 123 Home Visualizer

An offline desktop editor for kitchen and interior design. The starter project, Oak & Olive Kitchen, contains editable cabinets, a range, an island, and stools.

## Painting photos

Open **Painting** from the project dashboard or the kitchen editor. Drop a JPG, PNG or WebP room photo into the workspace, choose **Open photo**, or try the included demo. Wall detection starts automatically using a bundled DeepLabV3+ model on the CPU.

After detection, choose **Polygon lasso** and click around the wall you want to separate. Click the first point, press **Enter**, or choose **Separate wall** to close the outline. The outline selects only detected wall pixels. Repeat for each wall, then select a wall in the photo or from the **Walls** row to apply its own shade.

In **Shade Code**, choose **Apcolite**, **Ace / Apex**, **Royale**, or **Complete Shade Book** and search by shade name or code. The complete book includes all 2,224 shades from the supplied PDF, with its original colour values and 11 colour families. Use **Shade group** to browse by family. You can also enter a custom colour.

The preview keeps the photograph’s light, shadows, and texture. Use **Compare** to slide between the original and the painted photo. Turn on **Mask** to see the areas that will be repainted. Use **Add** or **Erase** to refine the selected wall, and **Ctrl+Z** to undo painting edits.

Choose **Export PNG** to save the edited image at the original pixel dimensions. Painting runs locally and supports input files up to 40 MB and 30 megapixels.

## Install on Windows

The Windows x64 installer includes the desktop runtime, editor, and model library for offline use. [Download the Windows installer](https://github.com/hritoslokeroy/123-Home-Paints-Software/releases/latest)

Run the downloaded setup program and choose an installation folder. No serial key is required. Open **123 Home Visualizer** from the Start menu or desktop shortcut. If the graphics driver cannot open the viewport, select **Restart with software 3D** from the viewport message.

The current build is unsigned, so Windows may display an unknown publisher prompt. The app stores its project library and render gallery under `%APPDATA%\123 Home Visualizer` for the current Windows account.

## Projects and room setup

**My projects** shows saved designs with floor plan thumbnails. Use the search field to find a project by its name or client. Choose **New project** to enter a project name and an optional client name. Click **Duplicate** on a saved project card to copy its design and client details into a separate project. Use the trash icon and confirm to delete a project and its saved renders. Click the project name in the editor header to edit its details.

Every project opens in **Room setup**. Start with an editable rectangular room. Set its dimensions, choose which perimeter walls to keep, and add interior walls if needed. Enable the floor and ceiling and use **Add beam** to set a beam's direction, width, drop, and offset. Check your layout in **2D** or **3D**, then choose **Kitchen & Furniture** to add cabinets and other models. Use **Room setup** from the design workspace to edit the room again.

Left-drag to orbit in 3D and right-drag to pan at the current angle. Hold **W** or **S** to move the camera forward or backward along the floor, **A** or **D** to move left or right, and **Q** or **E** to raise or lower it. The camera keeps its viewing angle as it moves. In 2D, left-drag the background to pan. Press **T** to cycle through **Select**, **Move**, and **Rotate** in Room setup and Kitchen & Furniture, or while editing parts in Make a Cabinet.

Click a room element to select it and show its orange wireframe. With **Move room elements** active, drag the selected element. A selected wall's end handles shorten or extend that end independently, and the perimeter wall fields accept exact start and end positions. Drag the selected wall body to resize the room from that side. Interior walls and pillars move across the floor, and ceiling beams slide across the room. Choose **Hard Snap** to use the grid at every step, **Soft Snap** to snap near the grid, or **Snap Off** for 1 mm precision. Hold **Shift** for 1 mm steps during a drag, or press **Esc** to cancel it.

Select room elements in the viewport or through **Select room element** in either workspace. Use the rotation ring or **Space** to turn the selection, and **Delete** to remove it. Wall-attached windows turn 90° within their opening. In **Windows**, pick an enabled perimeter wall and choose **Picture window**, **Sliding window**, or **Casement window**. With **Move** active, drag the window along its wall in 2D or 3D. In 3D, drag up or down to change its sill height. The wall opening and tiles move with it. Windows admit daylight in renders.

Open **Wall editor** from Room Setup or Kitchen & Furniture. Select a wall in the 2D elevation and set where the tile coverage starts, how far it goes up the wall, and the width, height, and depth of each tile. Choose a layout, texture, and color, then **Apply to wall**.

**AutoSave** saves the project on this computer. With **AutoSave** off, press **Ctrl+S** or choose **Save project**. A save includes the undo and redo history so **Ctrl+Z** can go back to the first recorded edit after you reopen the project. Projects saved before version 1.26 start their history from the saved version they open with.

Use the download icon on a project card to export a `.123hv` design, or choose **Open project file** to import one. Use the same steps to transfer a design from the browser edition. Imported files and copies opened through **Recover files** start their own edit history. Save any renders you want to transfer as PNGs.

## Design, render, and export

The **Base cabinets** library has **SEMI** and **FULL** sections. **SEMI** includes single- and double-door frames, a narrow pullout, and two- and three-drawer base units. The semi pullout and drawer units sit directly on the floor. **FULL** includes single-, double-, three-, and four-door cabinets and two- and three-drawer units with complete cases and recessed walnut skirting. The skirting panels appear in the cut list. Use **Door hinge** to choose left- or right-hand opening for the single-door units and **Drawer front proportions** to set the relative front heights of the drawers.

Use the trash icon on a model card to remove it from the library. The **Removed models** button lets you restore any removed unit. Cabinets already placed in a project remain part of that project and its cut list.

Choose **Make a Cabinet** from the kitchen workspace to open a separate cabinet editor. Start with a cabinet template or copy the cabinet selected in the kitchen. Edit the dimensions, finish, or parts, then choose **Save to library**. Enter a cabinet name and select its category and, for base cabinets, its **SEMI** or **FULL** section. Saved cabinets are available in all your projects on this computer. Each placement is an independent copy that travels with its exported project file.

Open **Universal Parameters** below **Kitchen & Furniture** to apply finishes, upper and lower handles, edgebanding, and BWP plywood thickness with one **Apply to project** action. The applied values become the defaults for newly placed cabinets and plywood fillers in that project. Lower handle choices are aluminium G-profile finishes. The initial fabrication values are 0.8 mm interior edgebanding, 1 mm exterior edgebanding, and 16 mm BWP plywood. Plywood thickness sets the standard board size. The cut list includes applied finish, core material, and edgebanding specifications alongside the panel dimensions.

Select a cabinet and open **External finish** or **Internal finish** under **Laminates** in the inspector. Choose **Century**, **Virgo**, or **Acrylic** and search by name or product code. The same library is available in **Make a Cabinet** and **Universal Parameters**. Catalogue swatch images are bundled for use in the 3D viewport and rendered images. The cut list records the selected finish references.

Select a cabinet to see its nearest gaps along X, Y, and Z. Click a millimetre label, type a new gap, and press **Enter** to move the selected cabinet. Measurements use the cabinet body dimensions and the room's wall, floor, and ceiling positions. The **Cabinet gaps** section lists all available gaps, including elevation in the 2D floor plan.

To place one cabinet next to another, select the cabinet to move, press **O**, and point at the other cabinet. Click an orange arrow to place it flush on that side. The **Y** arrows stack the cabinets above or below each other. Side-by-side placement aligns the backs and uses the selected cabinet's current elevation and rotation.

Press **K** to preview the finish under the cursor. Sample a door or drawer fascia's external finish, then click other fronts to apply it. Before applying, the preview shows the hovered and sampled finishes. Press **J** to copy a handle and its colour between fronts, including from an upper cabinet to a lower door or drawer. The sampled handle appears beside the cursor. Press **Esc** to return to Select. Each front keeps its own copied finish and handle as part of the saved project.

Press **Ctrl+I** to open or close the selected cabinet. Clear the selection to open all cabinets together, or close them together when they are all open. Hover over the inside of an open cabinet in 3D and choose **Cabinet Internal Editor**. Select an opening in **Front elevation** or **3D perspective** to add a shelf, divider, door, or drawer. In perspective, drag the background to orbit the cabinet. Click a shelf or divider to select it, then drag it up or down for a shelf or left or right for a divider. The current snap mode applies during the drag. In either view, select a panel and click its millimeter measurement to edit the gap. The inspector has clearance fields for all six sides. Interior edits appear in the 3D scene, renders, and the cut list.

The **Filler** category has a flat horizontal plywood panel and an upright vertical plywood panel. The **Granite** category has an upright stone slab. Place each panel as its own object, then set its dimensions, thickness, position, and rotation in the Inspector. Choose black, grey, or brown granite for the slab. You can also add a vertical slab from a lower cabinet’s **Countertop and sink** controls.

Choose **Build** beside **Universal Parameters** for a top view of the countertop. The layout starts from the base cabinet footprints. Touching sections on the same level join into one slab, so L-shaped layouts keep their inside corner and separate islands stay independent. Drag a section or its corners to edit it, or enter exact dimensions and angles. Choose a granite texture and thickness, then **Generate** to place the slab. Sink cutouts update as the layout changes. The cut list includes the slab outline and cutouts in millimeters relative to the slab center.

1. Click a model on the canvas to select it and show its orange wireframe. Press **F** to focus the viewport and **Ctrl+C** to duplicate it. In **Move**, drag red **X** to move sideways, green **Y** to change elevation, or blue **Z** to move along the room's depth axis. Drag the selected model for free movement across the floor. Use the **Inspector** to set exact dimensions, placement, finish, and board thickness.
2. Use **Rotate selection** and drag the red **X**, green **Y**, or blue **Z** ring in 3D. The 2D floor plan shows the **Y** ring. Enter angles in the Inspector or press **Space** to turn 45° around Y. Choose **Scale selection** and drag a square axis handle to resize a model or cabinet part using the current snap mode. In Room setup, Scale resizes partitions, beams, and pillars.
3. Switch between the **2D** floor plan and the shadow-free **3D** perspective workspace. Use **Wireframe** beside the view controls to show or hide model edges over the shaded surfaces. As you orbit in 3D, walls between the camera and the room hide automatically. Choose **Render** for the current camera or an interior angle, then save the result as a PNG with the room lighting and shadows.
4. Select a cabinet and choose **Open cabinet** to swing its doors or pull out its drawers. The **Focus cabinet** crosshair brings it closer. Click an individual part in the viewport or choose it from the **Cabinet part** list. Use **Part width**, **Part height**, and **Part depth** to resize a panel in millimeters. Drag it with **Move**, use the colored X, Y, and Z arrows, or enter offsets in the Inspector. Press **Delete** or choose **Delete part** to remove it. **Edit parts** works on closed cabinets and open shelving. Use **Done editing** to return to moving the whole cabinet.
5. Select a lower cabinet to add granite or a sink. Pick the countertop material, slab thickness, and separate left and right overhangs in **Countertop and sink**. Open the **Room** tab to choose wall paint, backsplash tile layout and texture, and the floor material and color.
6. Open **Cut list** to review the panel schedule and export a CSV. The schedule includes resized cabinet parts, plywood fillers, and granite slabs with their selected material. Verify joinery, hardware, edge banding, cutouts, and site dimensions before fabrication.

Cabinet doors and drawer fascias are flat panels. Base units, islands, sideboards, and lower pantry doors start with aluminium G-profile handles fitted along the top edge of each front.

## Render with Cycles

Windows setup includes Cycles 5.4.0. Rendering runs locally, with no separate Blender or CUDA Toolkit installation. The 3D viewport stays interactive using the existing graphics engine. Cycles produces the PNG when you select **Render → Create render**.

Choose a **Cycles render device** in the Render dialog.

- **CPU** is the default. It works without a dedicated graphics card.
- **CPU + GPU** uses the CPU and one compatible NVIDIA CUDA graphics card together. Install a current NVIDIA driver with CUDA 13 support (580 series or newer). If Cycles cannot find a compatible card, this option is disabled. If a hybrid render fails, the app retries on the CPU and identifies the device used in **Renders**.

Rendered images use the project's geometry, laminate textures, material finishes, camera, and lighting. Cycles uses Open Image Denoise on supported CPUs. **Save PNG** exports the selected image. The browser edition keeps its two-worker CPU renderer.

Select **Interior** for an eye-level image with straight verticals. Wall cabinets and open shelves have automatic warm LED strips below their bottom panels in every 3D lighting mode. **Architectural** lighting also adds recessed ceiling lights and warm coves where there is clearance. **Daylight** and **Soft evening** are also available.

| Preset | Default size | When to use it |
| --- | --- | --- |
| Draft | 640 × 400 | Check the camera angle and lighting on an older PC |
| Balanced | 960 × 600 | Render a finished image on a slower processor |
| Photographic | 800 × 500 | Capture more bounced light, finer reflections, and softer highlights |

Start with Draft on a third- or fourth-generation Core i3. Choose 640 × 400 in **Image resolution** to reduce Photographic render time, or pick a larger size and allow more time. Render time varies with the camera, resolution, geometry, and processor. Cycles can generate a PNG while the viewport is unavailable. Use **Cancel render** to stop a render in progress.

### Check CPU and NVIDIA activity

[Download the standalone Windows check for 1.29.0](https://github.com/hritoslokeroy/123-Home-Paints-Software/releases/download/v1.29.0/123-Home-Visualizer-1.29.0-NVIDIA-Test.zip). Extract the ZIP and run `Check-Cycles.exe`. The test renders Oak & Olive Kitchen with CPU fallback disabled. Read `Report.txt` in the new results folder. The [test guide](tools/nvidia-check/README.txt) explains the readings and limitations.

## Build from source

For the Windows x64 desktop build, use Node.js 24, Python 3.12, Git with Git LFS, Ninja, CMake and Visual Studio 2022 with the x64 C++ tools. Run the following in an x64 Developer PowerShell. The first build downloads the matching Blender library bundle and CUDA build tools.

```sh
npm ci
python native/build.py
npm test
npm run desktop
npm run package:win
```

The unmodified standalone Cycles archive in `native/` is snapshot `7c48cb71e997a022595910549ab6c5a8bb6c0e8d` from the Blender Foundation. See [the Cycles license](native/CYCLES-LICENSE.txt). The build verifies the archive, substitutes the Visualizer session host for the sample command line application in the extracted copy, and builds CPU support and CUDA PTX kernels. The packaged runtime lives in `resources/cycles` outside Electron's archive.

`npm run package:win` writes the full NSIS installer to `release/`. The Windows release workflow verifies a silent install, compares the installed app and CUDA kernels to their build outputs, and renders an interior in the installed desktop app. Run the installer with `/S` for unattended installation.

For browser work, run `npm ci` and `npm run dev`. Native tests run when the renderer is present. Set `VISUALIZER_TEST_CYCLES` to an absolute executable path to require them explicitly.
