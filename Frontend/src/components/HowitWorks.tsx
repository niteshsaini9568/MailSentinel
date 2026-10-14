import { Link2, Tags, Inbox } from 'lucide-react'
const steps = [
  { Icon: Link2, number: '01', title: 'Connect your Gmail', description: 'Sign in through Google OAuth. Existing unread mail is checkpointed, so the workflow starts with new incoming messages.' },
  { Icon: Tags, number: '02', title: 'Make it your own', description: 'Create categories and choose replies or drafts. Add trusted organisations and enable PhishTrace when you are ready.' },
  { Icon: Inbox, number: '03', title: 'See the full picture', description: 'Review labels, response activity, and PhishTrace evidence in your dashboard. Incomplete assessments stay clearly marked.' },
]
export default function HowitWorks() {
  return <section id="how-it-works" className="site-container section-block">
    <div className="section-intro"><h2 className="section-heading">A little setup.<br />A clearer inbox.</h2><p className="section-description">From connecting your account to understanding the next message. Three steps, one workspace.</p></div>
    <div className="steps-grid">{steps.map(({ Icon, number, title, description }) => <article className="step-item" key={number}>
      <div className="step-top"><Icon size={30} strokeWidth={1} /><span className="mono-label">{number}</span></div>
      <div><h3>{title}</h3><p>{description}</p></div>
    </article>)}</div>
  </section>
}
