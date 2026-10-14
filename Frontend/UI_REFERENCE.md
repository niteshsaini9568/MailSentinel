# MailSentinel UI reference

Updated 14 October 2026 using the supplied SaasCN HTML snapshot, ZIP resources, and `shadcn-saas-landing` source as the visual reference.

- Uses the exact bundled Latin Geist and Geist Mono variable fonts through `next/font/local`. The supplied gradient image is self-hosted under `public/images`.
- Matches the reference's dark neutral palette, 1,400px container, dashed borders and diagonal texture, regular-weight display headings, tight tracking, understated buttons, asymmetric feature grid, FAQ disclosures and footer columns.
- Applies the same design to the home, login, auth-error, demo and dashboard routes, including label forms and PhishTrace panels/settings.
- Adapts reference copy to MailSentinel's implemented features. Removes unsupported user counts, testimonials, encryption claims and placeholder meeting widgets. PhishTrace privacy and advisory limits remain visible.
- Retains Google sign-in, cookie/CSRF requests, labels, reply/draft settings, assessment retry/feedback and sign-out. Mongo label `_id` values are normalised for the existing UI controls. No backend changes or new dependencies.
- Reference source attribution and MIT licence are preserved at `public/design-license.txt`. Original resources in the project root are unchanged.

Validation: `npm run lint`, `npm run build`, and `npm run test:ui` (after building). Four rendered-output checks cover navigation targets, local font assets, native FAQ disclosures, and public-page controls/privacy text. Local HTTP checks verify the routes and their CSS/font/script assets. These checks do not exercise client interactions.

Browser visual and authenticated interaction checks remain unverified. Computer Use ended because it could not determine the current Brave URL confidently enough to enforce its policy. No further browser control was attempted.

The app remains available on port 3001 using the production build. For hot reload, stop that frontend process and run `npm run dev -- --webpack -p 3001`.
