import React from 'react'
import './styles.css'

export const metadata = {
  description: 'code-index — RAG-powered code search',
  title: 'code-index',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main>{children}</main>
      </body>
    </html>
  )
}
