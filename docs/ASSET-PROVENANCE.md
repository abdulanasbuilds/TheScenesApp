# Asset provenance — The Scenes

**Last updated:** 12 December 2026
**Scope:** the fixture frontend (`VITE_DATA_MODE=fixtures`), the public marketing pages and the installed-app icons.

This file records where every non-generated image in `public/media/` came from, what licence applies,
and how it was prepared. It exists so the founder, a reviewer or a future agent can audit the media
without guessing.

Rules applied:

- no competitor screenshots, brand marks, icons or wording were copied;
- photography comes only from Wikimedia Commons files that carry CC0 or public-domain terms;
- product screenshots are captured from this application, never from another product;
- generated SVGs are made in-repo and contain no third-party marks;
- fixture imagery is temporary by design: the production reset will replace it with creator uploads.

## Photography

All photos were downloaded from Wikimedia Commons at a 1920 px-wide thumbnail, then centre-cropped and
resized locally with high-quality bicubic sampling and JPEG quality 84.

| File in `public/media/`   | Dimensions | Subject                                     | Licence       | Author / credit                                                | Source                                                                                        |
| ------------------------- | ---------- | ------------------------------------------- | ------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `guild-cover.jpg`         | 1084×576   | Programmer working at a laptop              | CC0 1.0       | Crew (Unsplash)                                                | https://commons.wikimedia.org/wiki/File:Programmer_at_work_(Unsplash).jpg                     |
| `design-cover.jpg`        | 1084×576   | Creative desk with Apple computer           | CC0 1.0       | Pixel.la Free Stock Photos                                     | https://commons.wikimedia.org/wiki/File:Creative-apple-desk-office_(24244073051).jpg          |
| `data-cover.jpg`          | 1084×576   | Africa at night from space                  | Public domain | NASA GSFC / NOAA NGDC, image by Craig Mayhew and Robert Simmon | https://commons.wikimedia.org/wiki/File:Africa_at_night_(Cropped_From_Entire_Earth_Image).jpg |
| `course-agents-cover.jpg` | 1460×752   | Macro photograph of code on a laptop screen | CC0 1.0       | Marc Mueller (seven11nash, Unsplash)                           | https://commons.wikimedia.org/wiki/File:Macro_laptop_coding_(Unsplash).jpg                    |

These files are referenced by `src/data/seed.ts` as community and course covers. The four earlier
generated cover SVGs were removed in the same change.

## Product screenshots

The public marketing pages show captures of this application and nothing else. They are produced by
`scripts/capture-marketing-shots.ts`, which starts its own dev server with `VITE_DATA_MODE=fixtures`
and `CAPTURE_CLIENT_ONLY=1`, signs in to a local example account, installs `window.__scenesCapture`
before render, and screenshots the running routes at desktop and phone widths. The capture flag is
never set for a normal dev server, a preview or a production build, and `src/data/seed.ts` stays
empty, so no example record is bundled or served to a visitor.

Every image sits under a caption that says it is a capture of the running app with example content,
not a customer account or a testimonial. The long-form tour copy also removed the invented numbers and
identities that an earlier gallery presented.

| File in `public/media/shots/`                                                          | Route captured                                                | Notes                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| `feed.jpg`                                                                             | `/c/studio-practice`                                          | First-run checklist dismissed; ends after the pinned post |
| `classroom.jpg`                                                                        | `/c/studio-practice/classroom`                                | Course grid at desktop width                              |
| `course.jpg`                                                                           | `/c/studio-practice/classroom/layout-honesty-hierarchy`       | Course overview                                           |
| `lesson.jpg`                                                                           | `.../layout-honesty-hierarchy/layout-honesty-hierarchy-m1-l1` | Lesson reader                                             |
| `members.jpg`                                                                          | `/c/studio-practice/members`                                  | Member directory                                          |
| `calendar.jpg`                                                                         | `/c/studio-practice/calendar`                                 | Session day selected                                      |
| `landing.jpg`                                                                          | `/communities/studio-practice`                                | Public scene page, cropped below the marketing header     |
| `creator-dashboard.jpg`                                                                | `/dashboard/creator`                                          | Creator workspace with the quick-start checklist          |
| `mobile-feed.jpg`, `mobile-classroom.jpg`, `mobile-calendar.jpg`, `mobile-landing.jpg` | the routes above at 390 px                                    | Served through `<picture>` below the small breakpoint     |

## Vendored avatars

The example members need portraits that do not belong to a real person. `public/media/notionists/`
holds twelve PNG renders of the DiceBear **Notionists** avatar set, drawn by Zoish and released under
CC0 1.0, fetched once by `scripts/fetch-showcase-avatars.ts` and vendored rather than hot-linked.
They are illustrations, so the example accounts never borrow a real face.

## Generated cover artwork

`scripts/make-showcase-covers.ts` renders four 1600×900 JPEGs from a hand-authored poster system: a
community wall (`studio-practice-cover.jpg`) and three numbered course walls
(`course-layout-cover.jpg`, `course-critique-cover.jpg`, `course-systems-cover.jpg`). The type is set
in the site's own display stack, the shapes are drawn in the script, and the only third-party element
is the CC0 DiceBear portrait described above. The same script regenerates them after a copy or palette
change, so the artwork is reproducible rather than a mystery binary.

## Generated brand marks

The wordmark logos and category icons are hand-written SVG files generated for this project. They do
not reproduce a competitor logo or a licensed typeface outline.

- `guild-logo.svg`, `design-logo.svg`, `data-logo.svg`
- `guild-icon.svg`, `design-icon.svg`, `data-icon.svg`

## Official brand mark

The Scenes mark is the founder-supplied official artwork: a folded-ribbon "S" owned by The Scenes.
It does not reproduce a competitor logo or a licensed typeface outline.

| File                                  | Purpose                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `public/brand/the-scenes-mark.svg`    | Source of truth: one closed path, transparent background, viewBox `0 0 912 1000`                                                      |
| `public/brand/the-scenes-icon.svg`    | Square application icon, mark centred in a `1000 1000` viewBox                                                                        |
| `public/icons/favicon.svg`            | Browser favicon, derived from the application icon                                                                                    |
| `src/components/brand/brand-mark.tsx` | The path as a React component drawn in `currentColor`; `BRAND_MARK_PATH` is generated from the source SVG and must not be hand-edited |

The path was traced from the founder's brand sheet into a single closed outline. App icons are
rebuildable, not hand-painted: `scripts/generate-pwa-icons.ts` reads the path from
`the-scenes-mark.svg`, rasterises it with 4×4 supersampling and composes it over the brand indigo
gradient at 192, 512, 512-maskable and 180 (Apple touch) sizes. After the mark changes, run
`bun scripts/generate-pwa-icons.ts` so the PNGs and the SVG cannot drift apart.

## Review checklist

1. Confirm the licence line for any new photo before it enters `public/media/`.
2. Record the Commons page, author and licence in the table above.
3. Confirm no real person is shown in a misleading endorsement context.
4. Recheck screenshots for internal or engineering-only wording before publishing them.
5. Keep the source URL available; do not rely on the local file alone.
