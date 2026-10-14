import Navbar   from '@/components/Navbar'
import Hero     from '@/components/Hero'
import Features from '@/components/Features'
import HowitWorks from '@/components/HowitWorks'
import Footer   from '@/components/Footer'
import FAQ from '@/components/FAQ'
import Image from 'next/image'

export default function HomePage() {
  return (
    <main>
      <Navbar />
      <Hero />
      <section id="inbox-preview" className="site-container section-block inbox-showcase" aria-labelledby="inbox-preview-title">
        <div className="section-intro">
          <p className="mono-label mb-4">A PLACE FOR EVERY MESSAGE</p>
          <h2 id="inbox-preview-title" className="section-heading">Different emails. The right labels.</h2>
          <p className="section-description">Job opportunities, meeting requests, invoices, and more. Your custom categories become colour-coded Gmail labels, so you can spot what matters at a glance.</p>
        </div>
        <figure className="inbox-showcase-figure">
          <a href="/images/gmail-inbox-preview.png" target="_blank" rel="noreferrer" aria-label="View the illustrative labelled inbox at full size">
            <Image src="/images/gmail-inbox-preview.png" alt="Illustrative Gmail inbox for fictional user Alex Morgan, showing emails with Job Opportunity, Meeting Request, Project Update, Invoice, Support, and Newsletter tags." width={1808} height={870} sizes="(max-width: 1400px) 100vw, 1400px" className="inbox-showcase-image" />
          </a>
          <figcaption>Illustrative inbox with fictional names and messages. Select the image to view it at full size.</figcaption>
        </figure>
      </section>
      <Features />
      <HowitWorks />
      <FAQ />
      <Footer />
    </main>
  )
}
