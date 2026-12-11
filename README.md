# Paint Picker

Photograph patterned wallpaper, tap a colour, and copy a shortlist of the closest shades in your palette. Camera frames, photos and imported palettes stay in memory on the device. The demo shades and codes are fictional. With an authorised paint palette, take the estimated shortlist to a shop and compare a physical tester beside the wallpaper in daylight and under the room’s evening lights.

## Run locally

Use Node 22 or newer and npm.

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

For browser coverage, run `npx playwright install chromium` and `npm run smoke`. Use `BROWSER_CHANNEL=chrome npm run smoke` to use an existing Chrome installation. The smoke test builds and serves both deployment paths on port 4173.

## Install and GitHub Pages

Build for the origin root with `npm run build`. For a local GitHub Pages build, run `npm run build -- --base=/paint-picker-pwa/`. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. The checked-in Pages workflow runs the checks and deploys the tested project-path build when updates reach `main`. It can also be run manually from **Actions → GitHub Pages**. The manifest and worker resolve relative to the deployment path.

Visit over HTTPS and wait for the production service worker to finish precaching before testing offline. Install from the browser menu on Chrome or use Share → Add to Home Screen in Safari. For phone camera testing, serve the production build with trusted HTTPS, for example through a local HTTPS reverse proxy with a development CA trusted by the phone. An ordinary HTTP LAN address for Vite will generally block camera access.

## Palettes

The bundled [example palette](src/demo.json) contains original digital demo swatches and invented demo codes. [RAL offers a licensing programme](https://www.ral-farben.de/en/licensing) for integrating its colour references. A public chart alone does not establish redistribution rights, so the app ships with a fictional palette.

To add a retailer palette, obtain the swatches and permission for the intended use. Keep the retailer’s official codes and record how the hex values were obtained. If you intend to bundle or redistribute the file, confirm that the permission covers that use. Save a JSON file like the example and select **Import palette** in the app. Import multiple palettes and switch between them under **Paint palette** during the same session. The optional supplier label identifies the shop or catalogue while each shade retains its paint brand. When the label is omitted, a DIY.com source URL is labelled B&Q. This label describes the supplied data and does not verify product availability.

For B&Q, bring a wallpaper offcut and ask about [in-store colour matching](https://www.diy.com/services/paint-mixing). B&Q swatches are available to rank once you import an authorised palette.

| Field | Accepted values |
| --- | --- |
| `version` | Number `1` |
| `name`, `source` | Palette name and provenance |
| `sourceUrl` | Optional absolute HTTP(S) source link |
| `supplier` | Optional retailer or paint supplier name |
| `dataType` | `demo` for fiction, `digital` for digital approximations, `measured` for sRGB previews derived from measurements |
| `shades` | 1–5,000 entries with unique `id`, plus `name`, `code`, `brand` and six-digit sRGB `hex` |

## How matching works

The browser applies photo orientation when decoding JPEG, PNG and WebP. Uploads are capped at 20 MB, 50 megapixels and 12,000 pixels per side before decode. Frames are downscaled to a maximum edge of 1,600 pixels and read as sRGB. Sampling uses per-channel lower medians over a clipped 7×7 patch, skipping pixels with alpha below 250.

A patch is flagged for possible clipping if at least one fifth of its opaque pixels have a channel at or below 3 or at or above 252. Possible glare uses the same fraction with all channels at or above 240. A channel’s 10th-to-90th percentile spread of at least 35 triggers the mixed-colour hint. These simple cues help choose a more representative patch.

Color.js converts both sampled and palette sRGB values to CIE Lab with a D50 reference white and ranks them using CIEDE2000. IDs break equal-distance ties. A nearest distance of 15 or more triggers a loose-match hint. This is a UI heuristic rather than a validated acceptance threshold. The unit test uses the published [Sharma, Wu and Dalal supplementary data](https://hajim.rochester.edu/ece/sites/gsharma/papers/CIEDE2000CRNAFeb05.pdf).

## Real-device checklist

Run these checks in Chrome on a Pixel 10 Pro XL and Safari on an iPhone 16, both in-tab and installed. All physical checks are pending.

- Allow and deny camera permission, recover through browser settings, and confirm photo and sample fallback.
- Check rear-camera framing, capture, retake, and camera release. If available, try the torch and capture under diffuse daylight with the torch off.
- Use a rotated photo and sample near each edge. Verify that the marker aligns with the intended point.
- Load once online, then launch in airplane mode and try sample, local photo, import, and camera.
- Sample the same wallpaper patch across phones and in daylight and evening light. With an authorised paint palette, compare results with real swatches and a physical tester.

Browser automation uses a simulated camera and permission rejection. It also checks the sample, photo upload, copy, import and offline reload at both paths and observes their browser requests. Physical camera behaviour and colour accuracy require the device and swatch checks above.
