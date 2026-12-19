import { ButtonLink } from '../components/ui'
import { useTitle } from '../lib/useTitle'

export default function NotFound() {
  useTitle('Page not found')
  return (
    <div className="mx-auto max-w-xl px-5 py-32 text-center">
      <p className="text-6xl font-semibold text-gold">404</p>
      <h1 className="mt-4 text-2xl font-semibold text-white">Page not found</h1>
      <p className="mt-2 text-zinc-400">The page you are looking for does not exist.</p>
      <ButtonLink to="/" className="mt-8">Go home</ButtonLink>
    </div>
  )
}
