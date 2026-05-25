export function isNavLinkActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/'
  }

  if (href === '/repos') {
    return pathname === '/repos' || pathname.startsWith('/repos/')
  }

  return pathname === href || pathname.startsWith(`${href}/`)
}
