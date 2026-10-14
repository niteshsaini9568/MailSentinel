import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'

export default function Brand() {
  return <Link href="/" className="brand" aria-label="MailSentinel home">
    <ShieldCheck size={21} strokeWidth={1.5} aria-hidden="true" />
    <span>MailSentinel</span>
  </Link>
}
