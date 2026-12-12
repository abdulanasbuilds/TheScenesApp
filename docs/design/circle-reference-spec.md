# Circle reference study — The Scenes public redesign

Date: research captured from the live public pages at 1440px and mobile.
Reference pages: `https://circle.so/`, `https://circle.so/platform`, `https://circle.so/pricing`.
Captures: `.tmp-redesign/reference/` (outside the repository, disposable).

## What Circle does, measured

- Header: 68px tall, transparent over a full-bleed dark hero; wordmark left, five centre links, log in and a filled pill CTA right. White text, no border until needed.
- Hero: centred single column, max ~680px text; small social-proof badge, 64px/0.98 display heading (Inter 700, -1.5px tracking), one-sentence subhead at 18px, then a single inline conversion field; 1200px content width inside 1440px.
- Hero ground: deep navy `rgb(15,15,53)` with a large, soft two-colour glow. The colour is the atmosphere; there are no floating cards or decorative shapes.
- Proof strip: named logos at low contrast under the hero, then generous whitespace before the next section.
- Product showcase: a section heading at 40px, a horizontally scrolling tab row (11 product areas), and a 1200x746 product UI screenshot in a 12px-radius frame. The UI is the only image and it carries the section.
- Feature panels: full-width 1240px cards with a hairline border and 24px radius. Inside: 64px title, 20px description, tab pills, then a tinted 2-column panel (light blue / peach / lilac / mint per feature). Left column holds a short claim, checklist and a testimonial card; right column holds a product screenshot.
- Editorial splits: 50/50 text and imagery with a 16px radius, alternating sides; white and near-white grounds with 120–160px section spacing.
- Creator grid: five 3:4 portrait cards per row, name and role over the image; used as social proof rather than a feature list.
- Closing sections: a centred 48–64px statement, a single filled CTA, FAQ accordion, then a dark final CTA and a multi-column footer.
- Mobile: header collapses to logo + menu; hero heading drops to 40px/1.2 and the inline field stacks; the tab row becomes horizontally scrollable; feature panels stack text over UI; creator grid becomes a horizontal carousel.

## What The Scenes reuses (design logic only)

1. Transparent dark header over a cinematic hero, then a solid header once scrolled.
2. One centred promise, one supporting sentence, two clear actions.
3. A real product surface immediately below the promise, presented as the main visual.
4. A tabbed product story (Community, Classroom, Live, Progress) using only implemented capability.
5. Alternating editorial splits with tinted panels for the two deeper stories.
6. A dark creator section, FAQ accordion, and a final CTA band.
7. 1200px content, 68px header, 96–144px section rhythm, 64px display type, hairline borders, 12–20px radii.

## What The Scenes does not copy

- Circle's colour system, logo, copy, screenshots, customer names, testimonials, ratings or G2/award claims.
- Fabricated social proof. The Scenes has no public customer evidence yet, so the proof sections are replaced by product truth, category coverage and an explicit not-live-yet answer.
- Circle's pricing page: `/pricing` in The Scenes redirects to registration; no pricing page is invented.

## Brand system held constant

- Mark: `public/brand/the-scenes-mark.svg` and the folded-ribbon `BrandMark`.
- Type: Inter / Inter Tight (existing `--font-sans` / `--font-display`).
- Colour: violet/indigo-led surfaces and actions, clay-600 for the public conversion CTA, slate neutrals, white and slate-50 paper. The hero and creator band use The Scenes' deep indigo; the product showcase stays on white so the page reads like the live site rather than a dark Circle clone.
- Controls: existing rounded-full `buttonClass` variants; product controls keep their 8px card radius, marketing panels use 16–24px, hairline rule borders.

## Page mapping

| The Scenes page                      | Circle pattern used                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `/`                                  | Dark hero + logo strip + tabbed product showcase + feature panels + creator section + FAQ + final CTA |
| `/become-a-teacher`                  | Dark hero + numbered workflow + product capability split + candid limitations + CTA                   |
| `/about`                             | Dark hero + editorial principles + what-is-live/what-is-not + CTA                                     |
| `/explore`, `/help`, community pages | Existing layouts kept; inherit the new shell, typography scale and footer                             |
