import { ChevronDown } from 'lucide-react'

const questions = [
  { question: 'What is MailSentinel?', answer: 'MailSentinel is a Gmail workspace for categorising new incoming mail, applying custom labels, and sending configured replies or saving drafts. PhishTrace adds advisory phishing findings alongside those categories.' },
  { question: 'How does PhishTrace assess a message?', answer: 'Local checks compare sender addresses, displayed links, and configured domains. A bounded AI assessment interprets requests for credentials, payment changes, and pressure to take risky actions. Every accepted AI finding cites an exact excerpt from the message.' },
  { question: 'Does a clean assessment mean an email is safe?', answer: 'No. No major indicators found means the supported checks completed without a major finding. It is not a safety guarantee. Missing content, unsupported attachments, and unavailable AI are shown as coverage gaps.' },
  { question: 'What happens to my email content?', answer: 'When you enable PhishTrace, bounded email text and relevant headers and link text are sent to your selected model provider. OAuth tokens, session secrets, and attachment contents are excluded. Evidence excerpts are stored with your account\'s email log.' },
  { question: 'Will MailSentinel reply to every message?', answer: 'Response behaviour follows your category settings. A category can send its configured reply or save a draft. PhishTrace is advisory and does not block those actions. Existing unread mail is checkpointed on first connection rather than automatically processed.' },
]

export default function FAQ() {
  return <section id="faq" className="site-container faq-section">
    <div className="faq-intro"><h2 className="section-heading">Frequently Asked<br />Questions</h2><p>Want to see it in action? <a href="/demo">Explore PhishTrace</a></p></div>
    <div className="faq-list">{questions.map(({ question, answer }) => <details key={question} name="faq">
      <summary>{question}<ChevronDown size={16} aria-hidden="true" /></summary><p>{answer}</p>
    </details>)}</div>
  </section>
}
