import React from 'react'
import { Inter } from 'next/font/google'
import './styles.css'
import { SiteHeader } from '@/components/layout/site-header'
import { QueryProvider } from '@/components/layout/query-provider'
import { getAuthSession } from '@/lib/server/auth-session'

const inter = Inter({ subsets: ['latin'] })

export const metadata = {
  description: 'code-index — RAG-powered code search',
  title: 'code-index',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getAuthSession()

  return (
    <html lang="en">
      <body className={inter.className}>
        <QueryProvider>
          <div className="min-h-screen">
            <SiteHeader isAuthenticated={session.isAuthenticated} />
            <main className="container py-12">{children}</main>
          </div>
        </QueryProvider>
      </body>
    </html>
  )
}
