# Shots
A tracker and ad free version of [rampatra/photography](https://github.com/rampatra/photography).

**Just follow the below steps and your website would be live in no time:**

1. Fork this repo by hitting the `Fork` button at the top right corner.
2. Enable github pages from the repo settings.
3. Upload your pictures to `images` directory. And a Github Action will add the photos where it needs to be.
4. Add your own custom domain in `CNAME` file or just remove the file if you don't own a domain and use the default domain that github provides ([yourusername].github.io/photography).
5. Update `baseurl` field in `_config.yml` file with whatever domain you used in step 4.
6. And that's it, your website is set. To view, go to [shots.pushpinderpalsingh.com/](https://shots.pushpinderpalsingh.com/) (or whatever you have in the CNAME file) and if you don't have one, you can go to [[yourusername].github.io/Shots](http://yourusername.github.io/Shots)

You can modify options trough `_config.yml` file.

## Gallery layouts

Choose a layout in `_config.yml`, then rebuild the site:

```yaml
gallery_layout: Masonry
```

| Value | Layout |
| --- | --- |
| `Thumbnail` | The original responsive grid with cropped thumbnails (default). |
| `Masonry` | Equal-width columns; each uncropped photo goes into the shortest column. |
| `Justified` | Uncropped photos in equal-height rows that fill the gallery width. An incomplete last row stays at the target height. |
| `Carousel` | One uncropped photo at a time, with previous/next buttons, arrow keys when focused, and horizontal swipes. |

Names are case-insensitive. Missing or unrecognized values use `Thumbnail`.
Masonry and Justified display images from `image_fulls_loc` so their original
aspect ratios are preserved, even when the files in `image_thumbs_loc` are square.
Masonry uses columns at least 320 pixels wide (where space permits), capped at
four columns on large displays. Justified rows grow with the gallery width to
keep desktop previews large, while retaining smaller rows on phones.
Every layout keeps the existing click-to-expand viewer and EXIF information.
The viewer grows out of the clicked photo and shrinks back into it on close;
inside it, the arrow keys or a sideways swipe move between photos, and a
downward swipe or `Esc` closes it. Gallery photos fade in only once they are
fully decoded, and with *reduce motion* enabled the viewer simply fades.
Carousel navigation stops at the first and last images, shows a position counter,
and adds navigation dots for galleries with 2–12 images.

The alternate layouts follow the layout behavior of
[Gallery View for Obsidian](https://github.com/mkshp-dev/obsidian-gallery-plugin).

## Display mode

The **Display** button in the site's bar opens a full-screen, photos-only
slideshow modelled on the macOS *Shifting Tiles* screensaver (and
[hermanbanken/shiftingtiles](https://github.com/hermanbanken/shiftingtiles)).
Rows of uncropped photos fill the screen; every few seconds one photo zooms
away and its row slides over to close the gap, alternating directions between
rows, while a new photo enters from off screen. Photos are shuffled and not
repeated on screen unless the gallery is too small to fill it.

- `Space` pauses and resumes, the arrow keys shift immediately, and `Esc` exits.
  The controls and cursor hide while idle.
- The browser goes full screen where supported, and the screen is kept awake.
- Desktop screens show two rows; tall and portrait screens show more.
- With *reduce motion* enabled, photos cross-fade in place instead of moving.
- Link to `index.html#display` to open the site straight into display mode,
  for example on a TV or a photo frame.

## Map view

The **Map** button in the site's bar switches the gallery to a map showing
where each photo was taken, using the GPS coordinates in the photo's EXIF
metadata. The button then reads **Gallery**; click it, or use the browser's
Back button, to return.

- Each photo is a small pin. Nearby photos share a pin with a count; clicking
  it zooms in until they separate, and photos taken at the same spot are
  listed in a popup.
- Pins show the small files in `image_thumbs_loc`, falling back to the
  gallery photo when a thumbnail is missing.
- Clicking a photo opens it in the usual viewer, with its EXIF caption.
- Locations are read when the map is first opened, downloading only the first
  128 KB of each full-size photo, where EXIF is stored. Photos without
  coordinates are counted but not placed.
- Link to `index.html#map` to open the site straight into the map.

Photos only appear when their files keep their location. Many editors and
phones remove it on export (in Lightroom, the *Remove Location Info* export
option), so check that setting. Keep in mind that published coordinates are
readable by anyone who downloads a photo, map or no map.

The map uses [Leaflet](https://leafletjs.com) (bundled as `assets/js/leaflet.js`
and `assets/css/leaflet.css`) and Esri's World Dark Gray Canvas tiles; the tile
source is set at the top of `assets/js/map.js`.

To rebuild the committed CSS and JavaScript after editing their sources:

```sh
npm ci
npm run build
```

To resize newly added source photos in `images/` into `images/fulls/` and `images/thumbs/`, or re-optimize existing thumbnails:

```sh
npm run resize
npm run optimize-thumbs
```

Both also record each full-size photo's dimensions in `_data/photos.json`, which
lets Masonry and Justified lay out photos before they download. If you add
photos to `images/fulls/` by hand, refresh it with `npm run sizes`.

Run the browser regression checks with `npm test`. They use an installed
`/usr/bin/chromium`, a browser specified by `CHROMIUM_PATH`, or Playwright's
Chromium (install it with `npx playwright install chromium`). The tests render
the Liquid templates with fixture images and exercise the committed assets.

## Browser support

**Browser Support:** Target latest evergreen browsers (Chrome, Edge, Firefox, and Safari) using native modern web APIs (ES modules, `<dialog>`, CSS Grid, CSS Scroll Snap, `dvh`, `linear()` spring easing, CSS `mask` SVG icons, `fetch` range requests, and `DataView` EXIF parsing) without legacy polyfills or obsolete vendor prefixes.

## Acknowledgment
- I am not a web developer. All the credit for this website goes to [Ram](https://github.com/rampatra).
