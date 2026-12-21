# Website Assistants discovery

Set `RR_SEO_ORIGIN` on the production web project to its public HTTPS origin
(for example, `https://assistants.example.com`) and rebuild. Use a DNS hostname
without a path, port, credentials, query or fragment. Leave this variable unset
on previews, development and demo deployments. On Vercel, expose the system
variables so the build sees `VERCEL_ENV=production`. Keep the default
`NEXT_PUBLIC_RELEASE_SCOPE=website-agents`. The OAuth and MCP issuer
`APP_URL` is independent.

Only `/website-assistants` opts into indexing. The root app, sign-in and
other pages inherit noindex. The product URL must be the sole sitemap entry
and match the canonical, Open Graph URL and llms.txt link. Check the public
page without a session, its sign-in link, /robots.txt, /sitemap.xml,
/llms.txt, /manifest.webmanifest and /og.png after deploying. With no valid
production origin or on a preview, expect noindex, disallow-all, an empty
sitemap and no llms.txt content. To disable discovery, unset the variable
and rebuild. Crawler directives do not replace authentication.

The logo, favicon variants, app icons and social image are local copies from
revenuesrocket-landing at 972528b. No external landing deployment is required.
