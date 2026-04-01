import React from 'react'
import { Inter } from 'next/font/google'
import './styles.css'
import { SiteHeader } from '@/components/layout/site-header'

const inter = Inter({ subsets: ['latin'] })

export const metadata = {
  description: 'code-index — RAG-powered code search',
  title: 'code-index',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <div className="min-h-screen">
          <SiteHeader />
          <main className="container py-12">{children}</main>
        </div>
      </body>
    </html>
  )
}
