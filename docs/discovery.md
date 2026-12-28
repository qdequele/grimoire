# Search and AI discovery

## Release checks

`pnpm build` checks the HTML, sitemap and robots rules without executing the app. After deploying, run `pnpm seo:check --live` to check the production URLs and both homepages with five crawler user agents. This tests HTTP responses. Only provider reports or verified server logs can establish whether a crawler visited or indexed a page.

For [Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters/), use the verified property for https://www.legrimoire.quest/. If verification is needed, the build accepts the public HTML meta tag content values in GOOGLE_SITE_VERIFICATION and BING_SITE_VERIFICATION. Domain verification via DNS is separate. Submit https://www.legrimoire.quest/sitemap.xml once verified. Compare the last complete 28 days against the preceding 28 by landing page and query. Record impressions, clicks, CTR, average position, indexed URLs and exclusion reasons. Check both homepages individually after a release.

## PostHog

Use this SQL insight for visits and actions grouped by source. A visit here means a browser document that displayed at least one public page. Do not count automatic pageviews as well. Filter on public_action and break down by properties.action to separate rolls, generation, print requests, downloads and dashboard or map previews.

```sql
SELECT properties.discovery_channel AS channel,
       properties.discovery_provider AS provider,
       properties.entry_language AS language,
       properties.entry_page AS landing_page,
       countIf(event = 'public_visit') AS visits,
       countIf(event = 'public_action') AS actions,
       countIf(event = 'user_signed_up') AS registrations,
       countIf(event = 'game_started') AS starts
FROM events
WHERE timestamp >= now() - INTERVAL 28 DAY
  AND properties.entry_page IS NOT NULL
GROUP BY channel, provider, language, landing_page
ORDER BY visits DESC
```

For conversion rates create a unique-user funnel from public_visit to user_signed_up to game_started, broken down by discovery_channel on the first step. Registration here covers the password signup event. Count only the first matching start per user. Attribution is in memory and will be lost after reloads, OAuth or confirmation redirects. A print request does not prove a PDF was saved. Missing referrers are unknown. Search engine referrals may include AI answers.

## AI answer benchmark

Run `node scripts/geo-report.mjs > /tmp/answers.json` for each engine and review date. Keep the 15 English and 15 French questions fixed. Run each question in a fresh conversation with search enabled, using the same engine, region and settings on each run. Record the engine and date. Score each result with three booleans.

- **mentioned** means the answer identifies this Grimoire product unambiguously.
- **recommended** means the answer suggests using Grimoire for the task.
- **cited** means it links to legrimoire.quest or www.legrimoire.quest as a source.

Leave all three values null for an untested prompt. Run `pnpm geo:report /tmp/answers.json` for fractions by language and coverage. Compare complete runs monthly. Citation rates measure the reviewed answers only. PostHog measures visits, which can occur independently of citations.
