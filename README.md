# Ad Geerdink

This repository holds the source of the personal website of Ad Geerdink: news, blog, projects and an about page, built with [Jekyll](https://jekyllrb.com/).

## Structure

- `_config.yml`: Jekyll configuration, including the `features` switches (blog, news, newsletter, testimonials, sharing, contact form)
- `_data/`: site settings, navigation, footer and author details
- `_includes/`, `_layouts/`: page templates
- `_plugins/`: site plugins (switching the blog and news sections on or off)
- `collections/`: content (`_pages`, `_posts`, `_news`, `_projects`, `_testimonials`)
- `component-library/`: page components (HTML templates and SCSS) used through the Bookshop Jekyll plugin
- `assets/`, `images/`, `js/`: stylesheets, images and scripts
- `google-apps-script/`: the contact form backend (runs in Google Apps Script, not part of the website build)
- `.github/workflows/pages.yml`: builds and publishes the site to GitHub Pages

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
2. **Settings > Secrets and variables > Actions > Variables**: add two repository variables for the contact form:

   | Variable | Value |
   |---|---|
   | `CONTACT_FORM_ENDPOINT` | Apps Script web app URL (ends in `/exec`) |
   | `RECAPTCHA_SITE_KEY` | reCAPTCHA v3 site key |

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
