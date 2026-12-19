import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import { motion } from 'framer-motion'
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
const Home3D = lazy(() => import('./pages/Home3D'))
const Agent = lazy(() => import('./pages/Agent'))
const Tools = lazy(() => import('./pages/tools/Tools'))
const Recommend = lazy(() => import('./pages/tools/Recommend'))
const Estimate = lazy(() => import('./pages/tools/Estimate'))
const Invest = lazy(() => import('./pages/tools/Invest'))
const Design = lazy(() => import('./pages/tools/Design'))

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

/** Shown while a page's code loads: the logo, breathing. */
function PageLoader() {
  return (
    <div className="grid min-h-[70svh] place-items-center">
      <div className="flex flex-col items-center gap-4">
        <span className="grid h-12 w-12 animate-pulse place-items-center rounded-xl bg-gradient-to-br from-[#e6c487] to-[#b8863b] font-display text-xl font-bold text-ink">PV</span>
        <span className="h-0.5 w-24 overflow-hidden rounded bg-white/10"><span className="block h-full w-1/3 animate-[loadbar_1.1s_ease-in-out_infinite] bg-gold" /></span>
      </div>
      <style>{'@keyframes loadbar{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}'}</style>
    </div>
  )
}

export default function App() {
  const { pathname } = useLocation()
  const immersive = /^\/(tour|walk|home3d)\//.test(pathname)
  return (
    <div className="flex min-h-screen flex-col">
      <ScrollManager />
      {!immersive && <Navbar />}
      <main className="flex-1">
        <Suspense fallback={<PageLoader />}>
          {/* each page fades in, so moving between pages feels like one app */}
          <motion.div key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/listings" element={<Listings />} />
            <Route path="/society" element={<SocietyPage />} />
            <Route path="/society/unit/:unitId" element={<SocietyUnit />} />
            <Route path="/society/:buildingId" element={<SocietyBuilding />} />
            <Route path="/property/:id" element={<PropertyDetail />} />
            <Route path="/tour/:id" element={<Tour />} />
            <Route path="/walk/:set" element={<Walk />} />
            <Route path="/home3d/:unitId" element={<Home3D />} />
            <Route path="/agent" element={<Agent />} />
            <Route path="/tools" element={<Tools />} />
            <Route path="/tools/recommend" element={<Recommend />} />
            <Route path="/tools/estimate" element={<Estimate />} />
            <Route path="/tools/invest" element={<Invest />} />
            <Route path="/tools/design" element={<Design />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </motion.div>
        </Suspense>
      </main>
      {!immersive && pathname !== '/agent' && <Footer />}
    </div>
  )
}
