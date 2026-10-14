import { Tags, ScanLine, FileText, SlidersHorizontal } from 'lucide-react'
const features = [
  { Icon: Tags, title: 'An inbox that understands your priorities', description: 'Describe a category in your own words. AI helps turn it into a classification rule and applies the matching Gmail label to new messages.', wide: true },
  { Icon: ScanLine, title: 'Evidence, not just a warning', description: 'PhishTrace combines local checks with AI interpretation, with excerpts that show why a message needs review.', wide: false },
  { Icon: FileText, title: 'Reply on your terms', description: 'Choose an automatic response or save a draft for each category. Keep repetitive replies out of your way.', wide: false },
  { Icon: SlidersHorizontal, title: 'Your account. Your rules.', description: 'Manage labels, trusted organisations, and approved domains in one place. Enable PhishTrace only after reviewing how your content is processed.', wide: true },
]
export default function Features() {
  return <section id="features" className="site-container section-block">
    <div className="section-intro"><h2 className="section-heading">Why MailSentinel?</h2><p className="section-description">Practical tools to keep your inbox organised and make suspicious messages easier to understand.</p></div>
    <div className="feature-grid">{features.map(({ Icon, title, description, wide }) => <article key={title} className={`feature-item ${wide ? 'feature-wide' : ''}`}>
      <Icon size={32} strokeWidth={1} aria-hidden="true" /><div><h3>{title}</h3><p>{description}</p></div>
    </article>)}</div>
  </section>
}
