import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import { Spinner } from './components/ui'
import Home from './pages/Home'
import NotFound from './pages/NotFound'

// Every page but the home page is code-split, so the first visit downloads only what it shows.
const Listings = lazy(() => import('./pages/Listings'))
const PropertyDetail = lazy(() => import('./pages/PropertyDetail'))
const SocietyPage = lazy(() => import('./pages/SocietyPage'))
const SocietyBuilding = lazy(() => import('./pages/SocietyBuilding'))
const SocietyUnit = lazy(() => import('./pages/SocietyUnit'))
const Tour = lazy(() => import('./pages/Tour'))
const Walk = lazy(() => import('./pages/Walk'))

function ScrollManager() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) {
      // Content above the anchor (e.g. fetched listings) may still be loading,
      // so scroll again once it has settled.
      const el = () => document.getElementById(hash.slice(1))
      el()?.scrollIntoView({ behavior: 'smooth' })
      const fix = () => {
        const target = el()
        if (target && Math.abs(target.getBoundingClientRect().top - 80) > 40) {
          target.scrollIntoView({ behavior: 'instant' })
        }
      }
      const timers = [900, 1500].map((ms) => window.setTimeout(fix, ms))
      return () => timers.forEach(clearTimeout)
    }
    window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

export default function App() {
  const immersive = /^\/(tour|walk)\//.test(useLocation().pathname)
  return (
    <div className="flex min-h-screen flex-col">
      <ScrollManager />
      {!immersive && <Navbar />}
      <main className="flex-1">
        <Suspense fallback={<Spinner label="Loading…" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/listings" element={<Listings />} />
            <Route path="/society" element={<SocietyPage />} />
            <Route path="/society/unit/:unitId" element={<SocietyUnit />} />
            <Route path="/society/:buildingId" element={<SocietyBuilding />} />
            <Route path="/property/:id" element={<PropertyDetail />} />
            <Route path="/tour/:id" element={<Tour />} />
            <Route path="/walk/:set" element={<Walk />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!immersive && <Footer />}
    </div>
  )
}
