import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { ThemeProvider } from '@/components/ThemeProvider'
import './globals.css'

const geist = localFont({ src: './fonts/Geist.woff2', variable: '--font-geist-sans', weight: '100 900', display: 'swap' })
const geistMono = localFont({ src: './fonts/GeistMono.woff2', variable: '--font-geist-mono', weight: '100 900', display: 'swap' })

export const metadata: Metadata = {
  title:       'MailSentinel | AI-Powered Email Automation',
  description: 'Organise Gmail with custom labels, automate replies or drafts, and review suspicious messages with evidence from PhishTrace.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${geist.variable} ${geistMono.variable} dark`}>
      <body className="antialiased">
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
