import type { View } from '../router';
import { site } from '../state';
import { setTitle } from '../ui/components';
import { html, setHTML } from '../ui/dom';

type LegalPage = 'privacy' | 'terms';

export function legalView(page: LegalPage): View {
  return {
    render(outlet) {
      const privacy = page === 'privacy';
      const title = privacy ? 'Privacy policy' : 'Terms of use';
      setTitle(title, site.name, {
        description: privacy
          ? `How ${site.name} handles account, site usage, and optional analytics data.`
          : `Terms for using ${site.name}, its songbook content, and public features.`,
      });
      setHTML(
        outlet,
        privacy
          ? html`<article class="container page legal-page">
              <header class="page-head"><p class="eyebrow">${site.name}</p><h1>Privacy policy</h1><p class="muted">Last updated: December 3, 2026</p></header>
              <p>This policy explains what information is handled when you use ${site.name}. It is written for this site and should be reviewed by the site operator for their actual hosting, analytics, and legal requirements.</p>
              <h2>Information handled</h2>
              <ul>
                <li><strong>Songbook content:</strong> song titles, artist names, chords, lyrics, tabs, notes, tags, and album art added by the administrator.</li>
                <li><strong>Administrator account:</strong> the username and password verification data needed to protect the admin area. Passwords are not stored as plain text.</li>
                <li><strong>Optional personal account:</strong> if you register, your username and Argon2id password hash, bookmarks, private collections and setlists, saved rhythm patterns, and practice session durations/tempos are stored in the songbook database. Song pages you bookmark or practice are linked to your account.</li>
                <li><strong>Security and hosting data:</strong> Cloudflare may process IP addresses, request details, and technical logs to deliver and protect the service.</li>
                <li><strong>Login security:</strong> administrator and personal-account login failures and personal-account registration attempts are rate-limited using request IP information. Cloudflare Turnstile may process challenge data and request IP for administrator login and public song comments.</li>
                <li><strong>Essential storage:</strong> signed HttpOnly session cookies are used for administrator and personal-account login. Theme and interface preferences may be stored in this browser.</li>
              </ul>
              <h2>Optional analytics</h2>
              <p>If the administrator has configured Google Analytics 4 or Microsoft Clarity, those services are loaded only after you choose <strong>Accept</strong> in the analytics prompt. If you reject, their scripts are not loaded. You can reopen your choice using “Cookie settings” in the footer. If enabled, the services may receive information such as pages viewed, device and browser details, interactions, and approximate location under their own privacy policies.</p>
              <p>Google and Microsoft process information according to their respective privacy terms. This site does not sell personal information. Analytics configuration can change; consult the consent prompt and provider notices for current providers.</p>
              <h2>Embedded media and external links</h2>
              <p>Some songs may include YouTube or Vimeo video embeds. When an embedded video is displayed, the provider may receive technical information from your browser. External sites linked from this site have their own privacy policies.</p>
              <h2>Retention and your choices</h2>
              <p>Public songbook information remains until the administrator edits or deletes it. Personal-account information remains until you delete your account from the account page; account deletion removes your personal bookmarks, collections, setlists, rhythm patterns, and practice history. Cloudflare’s infrastructure logs are retained according to Cloudflare’s policies. You can reject optional analytics or clear this site’s browser storage.</p>
              <h2>Contact</h2>
              <p>For questions or requests, contact the site operator through the project’s <a href="https://github.com/ivansostarko/chords-app" target="_blank" rel="noopener">GitHub repository</a>.</p>
            </article>`
          : html`<article class="container page legal-page">
              <header class="page-head"><p class="eyebrow">${site.name}</p><h1>Terms of use</h1><p class="muted">Last updated: December 3, 2026</p></header>
              <p>By accessing ${site.name}, you agree to these terms. If you do not agree, do not use the site.</p>
              <h2>Songbook content and rights</h2>
              <p>Song titles, artist names, chords, lyrics, tablature, arrangements, and artwork may be protected by copyright or other rights. The site operator and contributors are responsible for ensuring they have permission to publish material they submit. Public availability does not grant permission to copy, perform, distribute, or reuse content.</p>
              <p>You may use the site for lawful personal browsing and practice. You must obtain any permissions required by the rights holders before reproducing or redistributing song content.</p>
              <h2>Acceptable use</h2>
              <p>Do not attempt to bypass authentication, access unpublished drafts, disrupt the service, upload malicious files, or use the site in a way that violates applicable law or another person’s rights.</p>
              <p>Personal accounts are optional and for individual use. Keep your password secure and do not create accounts to impersonate others or interfere with the service. Account recovery is not available by email; you can delete your account and personal data from the account page.</p>
              <h2>Accuracy and availability</h2>
              <p>Chords, lyrics, tabs, tuning information, and other song data are provided for convenience and may be incomplete or inaccurate. Verify material before relying on it. The site is provided “as is” and may be changed, interrupted, or removed without notice.</p>
              <h2>Third-party services</h2>
              <p>The site may link to or embed third-party services, including video providers and optional analytics providers. Those services are governed by their own terms and privacy policies.</p>
              <h2>Changes and contact</h2>
              <p>These terms may be updated when the site changes. Continued use after an update means you accept the revised terms. For questions, contact the site operator through the project’s <a href="https://github.com/ivansostarko/chords-app" target="_blank" rel="noopener">GitHub repository</a>.</p>
            </article>`,
      );
    },
  };
}
