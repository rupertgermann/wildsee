# Wildsee

**[Watch in 4K, then walk](https://rupertgermann.github.io/wildsee/)** · **[Walk now](https://rupertgermann.github.io/wildsee/?walk)** · [Film only](https://rupertgermann.github.io/wildsee/Wildsee.mp4)

A 24-second film takes you down to the water at Lago di Braies in the Italian Dolomites. As the last shot fades into the live Three.js scene, you take over the camera. Press **W** or tap the scene to step in earlier.

[![Sunlit peaks reflected in Lago di Braies, seen from the stony shore](references/video/Wildsee.jpg)](https://rupertgermann.github.io/wildsee/)

## The 45-minute challenge

The original run used **Astra 6.3 in Persistent Mode** with 20 agents. The chat timer showed **44m 37s** for the film and walkable scene, **23 seconds** under the 45-minute limit.

![Original Wildsee chat showing the prompt and the timer reading "Worked for 44m 37s"](references/video/original-chat.png)

[@RezAIT00 posted the original prompt on X](https://x.com/RezAIT00/status/2137700827225632794). This is the version used for Wildsee.

> Spawn 20 Astra 6.3 agents all on fast
>
> You have 45 minutes to generate, in three js, the most photorealistic scene you possibly can. Think about all the little details, the lighting, everything, the water, nature, insects, reflections everything. Study real videos. It needs to look so real that someone say “what the fuck that’s not a video?” Go.\
> and when the video is done. i want to open the scene in my browser and walk around in it.

[Build notes](PROMPT.md#build-notes) · [What we learned from two lake videos](references/video/README.md)

## Walk and swim

Walk straight into the lake. Look down in the shallows to see minnows and light moving across the stones. Keep going and you'll start swimming as the lake bed drops away. Turn around for a view of the forest from the water, then swim back to walk ashore. You can explore 48 metres of shoreline, the woods behind it and about 40 metres of open water.

Use a browser with WebGL 2 and hardware acceleration. [Walk now](https://rupertgermann.github.io/wildsee/?walk) skips the opening choice and leaves the film unloaded. For slower GPUs, try [lower detail](https://rupertgermann.github.io/wildsee/?walk&quality=low).

On a touchscreen, drag and hold on the left half to move. Drag on the right half to look around. You can use both thumbs at once.

| Desktop controls | Action |
| --- | --- |
| W A S D | Walk, wade or swim |
| Mouse or arrow keys | Look around. Click to capture the mouse, press Esc to release it, or drag to turn. |
| Shift | Run or swim faster |
| C | Crouch while standing |
| Scroll | Zoom |
| Space | Play the film or start walking at the current shot |
| M | Toggle sound |
| F | Toggle fullscreen |
| R | Return to the opening view |
| H | Hide or show the controls |
| ? | Open the guide and credits |

## Downloads

The original v1.0.0 downloads let you walk along the shore. To swim offline, build the latest [standalone scene](#run-locally).

| File | What to open |
| --- | --- |
| [Offline bundle](https://github.com/rupertgermann/wildsee/releases/download/v1.0.0/Wildsee-offline.zip) | Unzip the folder and open `Watch.html` to watch the original 4K film and walk afterwards. Keep the three files together. |
| [Standalone scene](https://github.com/rupertgermann/wildsee/releases/download/v1.0.0/Wildsee.html) | Open this single HTML file to walk offline. **Play film** renders the camera path in real time. |
| [Original 4K film](https://github.com/rupertgermann/wildsee/releases/download/v1.0.0/Wildsee.mp4) | Play the 220 MB master in a video player. The [web edition](https://rupertgermann.github.io/wildsee/Wildsee.mp4) is 48 MB. Both are 3840 × 2160 at 30 fps with stereo sound. |

## How it works

The camera follows [one path](src/camera.js) for the film and the live scene. During playback the scene follows the video clock. Over the last half-second, the film fades out to reveal the same view in WebGL. The controls then ease the camera up to eye level.

Three.js draws the near shore, plants, rocks, wildlife and water. A mirrored camera supplies the reflections. The [water shader](src/water.js) uses depth and colour to bend the view of gravel and fish beneath the surface. The same waves move the waterline, floating leaves and the swimmer's viewpoint. Fish, footsteps and swimming strokes leave expanding ripples.

The film uses higher resolution textures and denser rock meshes. Each output frame combines 16 renders at different instants and subpixel offsets. The slow-motion dragonfly shot uses 40.

## Run locally

Use Node.js 24 and npm.

```sh
git clone https://github.com/rupertgermann/wildsee.git
cd wildsee
npm ci
npm run dev
```

Open [the development server](http://127.0.0.1:5187/). The scene uses metres, with Y pointing up and the lake at Y = 0.

- `npm run build` creates a static site in `dist/`. Run `npm run preview` to open it at [127.0.0.1:4187](http://127.0.0.1:4187/).
- `npm run standalone` also packs the interactive scene into `Wildsee/Wildsee.html` and creates `Wildsee/Watch.html`. It copies the web film unless a local `Wildsee/Wildsee.mp4` already exists.
- [GitHub Actions](.github/workflows/pages.yml) builds and deploys `dist/` to GitHub Pages on pushes to `main`. Relative URLs let the scene, credits and media load under the repository path. The browser requests the MP4 only when someone starts the film.

## Render another cut

The [capture tool](tools/capture.mjs) needs Chrome or Playwright Chromium and FFmpeg with libx264. With the preview server running, use a second terminal and a fresh output name.

```sh
HOST=http://127.0.0.1:4187 MOVIE=renders/lake.mp4 npm run capture
```

The encoder refuses to replace an existing movie. For a short proof, add `WIDTH=1280 SAMPLES=3 START=7 DURATION=2` before the command. Keep a replacement film in sync with the camera path if you change the cut.

## Browser checks

The checks use temporary browser profiles. If Chrome is unavailable, install Chromium with `npx playwright install chromium`. After `npm run standalone`, run the first two commands with the preview server running. The last two test local files with the browser offline.

```sh
HOST=http://127.0.0.1:4187/ npm run test:walk
npm run test:watch
FULL=1 npm run test:walk
OFFLINE=1 npm run test:watch
```

## Credits

The distant peaks and opposite shore come from [Pragser Wildsee](https://commons.wikimedia.org/wiki/File:Pragser_Wildsee_(3D_S%C3%BCdtirol).jpg), a panoramic photograph by Stiftung Südtiroler Sparkasse and 3D Pixel. Wildsee resizes, mirrors, reorients and colour grades the photo. The adapted panorama, film and preview images are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The [scene credits](https://rupertgermann.github.io/wildsee/credits.html) list the artists, scans, textures, reference footage and Three.js license. Each [asset folder](public/assets/) includes its own source notes. OpenAI Sound generated the lakeside ambience, footsteps and splashes.
