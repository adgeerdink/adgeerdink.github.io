# Ad Geerdink

This repository holds the source of the personal website of Ad Geerdink: stories, paintings up close, his lectures and news, built with [Jekyll](https://jekyllrb.com/).

## Structure

- `_config.yml`: Jekyll configuration, including the `features` switches and the season
- `_data/`: menu, footer, texts of Aanbod and expertise, seasons, categories, newsletter
- `_includes/`, `_layouts/`: page templates
- `_plugins/`: hides sections that are switched off or empty, and example items on the live site
- `collections/`: content, see below
- `component-library/`: page components (HTML templates and SCSS) used through the Bookshop Jekyll plugin
- `assets/`, `images/`, `js/`, `video/`: stylesheets, images, scripts and the banner video
- `google-apps-script/`: backends of the contact form and the newsletter (not part of the website build)
- `.github/workflows/pages.yml`: builds and publishes the site to GitHub Pages

## Adding content

Copy an example item, change it, and remove the line `example: true`. Items with that line only show up in local builds. A section without real items stays hidden on the live site, including its menu links.

| What | Where | Notes |
|---|---|---|
| Story | `collections/_posts` | The tag `sinterklaas` gives it the Sinterklaas look |
| News about Ad | `collections/_news` | |
| Event | `collections/_agenda` | Disappears by itself after the last day |
| "Door de jaren heen" | `collections/_portfolio` | `category` (from `_data/categories.yml`) decides on which activity page it appears |
| Painting | `collections/_paintings` | See below |
| Book | `collections/_publications` | Also set `features.publications: true` |
| Quote from a client | `collections/_testimonials` | `category` decides on which activity page it appears |
| Lezingen, Cursus, Dagvoorzitter, Open vraag | `_data/aanbod.yml` | `summary` for Aanbod, `text` for the page of its own |
| Areas of expertise | `_data/expertise.yml` | |

**Painting up close.** Prepare the two image sizes with `sh bin/prepare-painting.sh scan.jpg name` (needs ImageMagick); it prints the width and height to fill in. Each close-up in `details` has an `area: [left, top, width, height]` in percentages of the painting. Always fill in `source`. To show one close-up inside a story:

```liquid
{% include painting-detail.html painting="sint-nicolaasfeest" detail=1 %}
```

**Seasons.** The home page follows the calendar in `_data/seasons.yml`. Preview another season with `/?seizoen=lente`.

**Look.** All colours are variables in `component-library/shared/styles/0-settings/_B_color-scheme.scss`; sizes and the typeface are in `_A_variables.scss` next to it. The Sinterklaas pages use the same styles with other colours (`5-themes/_sinterklaas.scss`). Add `theme: sinterklaas` to a page to use them.

**Banner video.** Replace `video/banner.mp4` and `video/banner-poster.jpg`. Keep the video short, without sound and preferably under 5 MB.

## Develop locally

You need Ruby with Bundler, and Node.js for the npm scripts.

Install the Jekyll dependencies:

```bash
npm run jekyll:install
```

Run the website at http://localhost:6060:

```bash
npm start
```

Build the website into `_site/`:

```bash
npm run build
```

To test the contact form locally, copy `_config.local.example.yml` to `_config.local.yml` and fill in the Apps Script URL and reCAPTCHA site key. Git ignores that file; the npm scripts load it when it exists.

Blog and news pagination uses Pagebreak, which runs after the Jekyll build. The GitHub workflow runs it; the local scripts don't, so pagination doesn't work locally.

## Deploy to GitHub Pages

The workflow in `.github/workflows/pages.yml` builds the site on every push to `main` and publishes it. It's needed because GitHub Pages' built-in Jekyll build doesn't allow the Bookshop plugin or the site's own plugins.

One-time setup on GitHub:

1. **Settings > Pages > Build and deployment > Source**: choose **GitHub Actions**.
2. **Settings > Secrets and variables > Actions > Variables**: add the repository variables for the forms:

   | Variable | Value |
   |---|---|
   | `CONTACT_FORM_ENDPOINT` | Apps Script web app URL (ends in `/exec`) |
   | `RECAPTCHA_SITE_KEY` | reCAPTCHA v3 site key |
   | `NEWSLETTER_ENDPOINT` | Newsletter web app URL (see `google-apps-script/newsletter/README.md`) |

   These keep the values out of the repository. They are not secret: the published pages contain them, because the browser needs them to send the form. Ad's email address and the reCAPTCHA secret key are Script Properties in the Apps Script (see `google-apps-script/README.md`).

After changing a variable, run the workflow again (**Actions > Deploy site to GitHub Pages > Run workflow**) to publish it.

### Google Analytics (optional)

Analytics is off as long as `google-analytics` in `_data/general_settings.yml` is empty. To switch it on:

1. Create a Google Analytics 4 property with a web data stream for the site's domain.
2. Put its measurement ID (`G-XXXXXXXXXX`) in `google-analytics` in `_data/general_settings.yml`.

The tag only loads on the published site (`JEKYLL_ENV=production`), not when testing locally.

> [!IMPORTANT]
> **Arrange visitor consent before switching Analytics on.** Google Analytics places cookies and sends visitor data to Google. Under Dutch and EU rules (the Telecommunicatiewet's cookie rules and the GDPR/AVG) that normally needs the visitor's consent first, and the site has no cookie banner or consent mechanism yet. Before filling in the measurement ID, add one of:
>
> - a cookie banner that only loads the Analytics tag after the visitor agrees, or
> - Google's Consent Mode, with analytics storage set to "denied" by default and only granted after consent.
>
> Also mention Analytics in a privacy statement. The notice under the contact form currently only covers reCAPTCHA and the form data.

## Credits and license

This website is based on the [Vonge Jekyll template](https://github.com/CloudCannon/vonge-jekyll-bookshop-template), released under the MIT License. The original copyright and license notice is kept in [LICENSE](LICENSE), as the MIT License requires.
<<<<<<< Updated upstream
=======

The title of the Sinterklaas page is set in **Fette Egyptienne**, designed by [Dieter Steffmann](http://www.steffmann.de/), copyright (c) Typographer Mediengestaltung, 2001, all rights reserved. The font in [fonts](fonts) is not covered by the MIT License; see [fonts/fette-egyptienne.txt](fonts/fette-egyptienne.txt).
>>>>>>> Stashed changes
