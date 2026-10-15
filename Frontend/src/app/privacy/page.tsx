import type { Metadata } from 'next'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'

export const metadata: Metadata = {
  title: 'Privacy Policy | MailSentinel',
  description: 'How MailSentinel accesses, uses, stores, and shares Google account and Gmail data, including AI processing, retention, and deletion.',
}

export default function PrivacyPage() {
  return <>
    <Navbar />
    <main className="site-container privacy-page">
      <article aria-labelledby="privacy-title">
        <p className="mono-label">YOUR DATA AND YOUR CHOICES</p>
        <h1 id="privacy-title" className="section-heading">Privacy policy</h1>
        <p className="privacy-updated">Effective and last updated: 15 October 2026</p>
        <p>MailSentinel is a Gmail organisation and automation application operated by the MailSentinel project developer. This policy explains how we handle information when you visit the website, connect Gmail, configure automation, or use PhishTrace. It applies to the hosted service and the application when run locally. For privacy questions or data requests, contact <a href="mailto:itsniteshsaini6376@gmail.com">itsniteshsaini6376@gmail.com</a>.</p>

        <section aria-labelledby="information">
          <h2 id="information">1. Information we access and collect</h2>
          <ul>
            <li><strong>Google account information:</strong> Google sign-in requests your email address and basic profile information. Your email address identifies your MailSentinel account. We do not request or receive your Google password.</li>
            <li><strong>Gmail information:</strong> message and thread identifiers, sender and recipient addresses, headers, subject lines, snippets, message body text and HTML, links contained in messages, and labels. MailSentinel fetches messages to perform the features you enable. PhishTrace does not download attachments or visit links in messages.</li>
            <li><strong>Authorisation credentials:</strong> Google OAuth access tokens, refresh tokens, and expiry information, used to access Gmail while your connection remains authorised.</li>
            <li><strong>Settings and AI credentials:</strong> custom category names, classification instructions, colours, reply templates, automation preferences, trusted organisation domains, your selected AI provider, and API keys you supply.</li>
            <li><strong>Processing records:</strong> message identifiers, sender addresses, subjects, snippets, assigned categories, processing times and results, draft/reply status, and errors. When PhishTrace is enabled, records also include findings, quoted message evidence, assessment metadata, and feedback you submit.</li>
            <li><strong>Technical and support information:</strong> session identifiers and security tokens, service diagnostics, account/message identifiers in operational logs, and information you send when requesting support. Hosting providers may process IP addresses and request metadata when serving the application.</li>
          </ul>
        </section>

        <section aria-labelledby="purposes">
          <h2 id="purposes">2. Why we use this information</h2>
          <p>We use this information to authenticate your account; connect to Gmail; identify and classify new unread messages; create and apply Gmail labels; mark processed messages as read; create drafts or send replies according to your response settings; display processing history; prevent duplicate processing; and maintain and troubleshoot the service. Category and reply instructions you enter are used to carry out those features.</p>
          <p>If you enable PhishTrace, we use bounded message content, sender information, links, and your configured organisation domains to assess suspicious indicators and show supporting evidence. PhishTrace is advisory and is off by default. It does not guarantee that an email is safe or automatically block an otherwise configured reply.</p>
          <p>The background worker checks connected, signed-in accounts for new unread mail. The initial connection records existing unread message identifiers to avoid automatically processing that initial inbox history.</p>
        </section>

        <section aria-labelledby="permissions">
          <h2 id="permissions">3. Google permissions</h2>
          <p>Google asks you to authorise the following permissions before MailSentinel connects:</p>
          <ul>
            <li><strong>Basic account information</strong> (<code>userinfo.email</code> and <code>userinfo.profile</code>): identify the account used to sign in.</li>
            <li><strong>Read Gmail</strong> (<code>gmail.readonly</code>): retrieve messages for classification and optional phishing assessment.</li>
            <li><strong>Modify Gmail</strong> (<code>gmail.modify</code>): manage labels and message read status and perform configured mailbox actions.</li>
            <li><strong>Manage drafts and send mail</strong> (<code>gmail.compose</code>): save drafts and send configured replies from your account.</li>
          </ul>
          <p>You choose whether to grant access on Google&apos;s consent screen. These permissions can allow broader access than an individual feature needs; MailSentinel uses them for the functions described here. Connecting an account does not require sharing your Google password.</p>
        </section>

        <section aria-labelledby="ai">
          <h2 id="ai">4. AI providers and email content</h2>
          <p>AI processing takes place on external provider servers, including when you run MailSentinel locally. MailSentinel supports OpenAI, Google Gemini, and Groq. You supply an API key and select the provider in Model providers; requests use that selected provider rather than silently switching to another one.</p>
          <p>For classification, MailSentinel sends bounded email text and your category instructions to the selected provider. AI-assisted category or reply tools can also send the instructions and text you submit. When PhishTrace is enabled, it sends bounded message evidence, relevant headers and links, and organisation context to that provider. These inputs can contain personal information about you and other people in your correspondence. Provider responses are used to produce categories, assisted text, and assessment findings.</p>
          <p>Your provider API key authenticates those requests. Google OAuth tokens are used for Gmail access and are not included as AI prompt content. MailSentinel does not use Gmail data to train or fine-tune general-purpose AI models. Your provider&apos;s API terms, account settings, processing locations, and retention rules also apply to information sent to it; this policy does not promise zero retention by external providers.</p>
          <p>Review your selected provider&apos;s data practices before enabling AI processing: <a href="https://openai.com/policies/privacy-policy/">OpenAI</a>, <a href="https://ai.google.dev/gemini-api/terms">Google Gemini API</a>, and <a href="https://groq.com/privacy-policy/">Groq</a>. Use API account settings and terms compatible with the protection of your Gmail data. Remove the provider key or revoke Google access if you do not want further processing.</p>
        </section>

        <section aria-labelledby="sharing">
          <h2 id="sharing">5. Sharing and Limited Use</h2>
          <p>We do not sell Google user data or use Gmail content for advertising, advertising profiles, credit decisions, or general-purpose AI model training. Transfers of Google user data are limited to providing or improving the user-facing features described in this policy, with the following recipients and circumstances:</p>
          <ul>
            <li><strong>Google:</strong> sign-in, Gmail retrieval, and the mailbox actions you authorise.</li>
            <li><strong>Your selected AI provider:</strong> the processing described above.</li>
            <li><strong>Infrastructure providers:</strong> Vercel serves the hosted frontend, Render hosts the deployed backend, and the configured MongoDB and Redis services store application records, sessions, and queued jobs. These services process the information needed for their roles. A locally operated installation uses the infrastructure configured by its operator.</li>
            <li><strong>Email recipients:</strong> configured replies are delivered through Gmail to their recipients, who receive the reply content and normal email headers.</li>
            <li><strong>Legal and security needs:</strong> disclosure when required by applicable law or necessary to investigate abuse, protect security, or protect users&apos; rights, consistent with Google&apos;s applicable user-data requirements.</li>
          </ul>
          <p>MailSentinel&apos;s use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
          <p>Human access to Google user data is restricted to circumstances permitted by those requirements, such as your affirmative consent to inspect specific data for support, necessary security investigations, or compliance with applicable law. Do not include passwords or API keys in support requests.</p>
        </section>

        <section aria-labelledby="storage">
          <h2 id="storage">6. Storage and security</h2>
          <p>Account records, Google OAuth tokens, settings, encrypted provider API keys, processing logs, and assessment evidence are stored in the backend database. Redis holds sessions, queued work, and temporary processing markers. Message content is fetched for processing; stored snippets and assessment quotes can retain portions of that content. Application and hosting diagnostics may also contain account or message metadata.</p>
          <p>Provider API keys are encrypted on the backend using AES-256-GCM. Account routes use session authentication and ownership checks, with CSRF protection for protected changes. The deployed service uses HTTPS; a local development installation can use HTTP on localhost. These safeguards do not mean every stored field is encrypted or that the service provides end-to-end encryption.</p>
          <p>Infrastructure and AI providers may process data outside your country. Processing locations depend on the deployment and provider account configuration. No storage or transmission system can be guaranteed completely secure.</p>
        </section>

        <section aria-labelledby="retention">
          <h2 id="retention">7. Data retention</h2>
          <p>Account information, OAuth tokens, settings, processing history, assessment evidence, feedback, and persistent duplicate-processing checkpoints currently have no scheduled automatic deletion period. They remain stored until removed by the operator, including in response to a verified deletion request. Signing out or revoking Google access does not automatically delete those records.</p>
          <p>Session cookies have a configured lifetime of one day, and temporary Redis processing markers expire after seven days. Signing out destroys the current session. Successfully completed background jobs are removed from the queue; failed jobs can remain for diagnosis. Removing a provider key in the dashboard deletes its saved application record.</p>
          <p>Infrastructure logs, backups, and information already sent to an AI provider follow the relevant provider&apos;s retention configuration and policies. They may persist after deletion from the active application database. Contact us for information about a particular deletion request; we do not claim a fixed backup deletion deadline.</p>
        </section>

        <section aria-labelledby="choices">
          <h2 id="choices">8. Your controls, access, and deletion</h2>
          <ul>
            <li><strong>Stop background polling:</strong> sign out of MailSentinel. Work already queued or in progress may still finish.</li>
            <li><strong>Revoke Gmail access:</strong> open <a href="https://myaccount.google.com/connections">your Google Account connections</a>, select MailSentinel, and remove its access. Further Gmail requests require valid authorisation.</li>
            <li><strong>Control AI features:</strong> disable PhishTrace, select a provider, or remove saved provider API keys in the dashboard. Removing keys does not erase requests already processed by that provider.</li>
            <li><strong>Request access, correction, or deletion:</strong> email <a href="mailto:itsniteshsaini6376@gmail.com?subject=MailSentinel%20data%20request">itsniteshsaini6376@gmail.com</a> from your connected Google address, specifying your request. We may verify account ownership before acting. There is currently no self-service account deletion button.</li>
          </ul>
          <p>A verified account deletion request covers your application account record and OAuth tokens, saved provider keys, custom categories and settings, email processing logs, PhishTrace evidence and feedback, and associated processing checkpoints and queued work under our control. Any legally required retention or provider backup limitations will be explained when handling your request.</p>
          <p>Deleting MailSentinel records does not delete your Gmail messages or undo labels, sent replies, or drafts already created in Gmail. Manage those in Gmail. For a locally operated installation, contact that installation&apos;s operator to remove its database, Redis records, logs, and backups; the hosted-service developer cannot delete files on another operator&apos;s computer.</p>
        </section>

        <section aria-labelledby="cookies">
          <h2 id="cookies">9. Cookies and browser storage</h2>
          <p>MailSentinel uses an HTTP-only session cookie to keep you signed in and protect account access. Browser storage can retain interface preferences and account identifiers used by the dashboard. Clearing browser storage does not delete backend records. This application does not include advertising trackers or advertising cookies; infrastructure providers can maintain their own operational logs.</p>
        </section>

        <section aria-labelledby="changes">
          <h2 id="changes">10. Policy changes and contact</h2>
          <p>We will update this page and its revision date when our data practices change. Material new uses of Google data will be disclosed before they begin, with renewed consent where required. For questions, privacy concerns, or requests about your data, contact the MailSentinel project developer at <a href="mailto:itsniteshsaini6376@gmail.com">itsniteshsaini6376@gmail.com</a>.</p>
          <p><Link href="/">Return to the MailSentinel homepage</Link></p>
        </section>
      </article>
    </main>
    <Footer />
  </>
}
