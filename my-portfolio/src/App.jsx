import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import Lenis from 'lenis'
import Intro from './page/Intro'
import Main from './page/main'
import '@marcius-studio/font'
import '@fontsource/space-grotesk'
import Header from './common/header'

// css
import './css/root.css'
import './css/gsap.css'
import './css/class.css'


function AppLayout() {
  const { pathname } = useLocation()
  const isIntroPage = pathname === '/' || pathname === '/intro'

  return (
    <>
      {!isIntroPage && <Header />}
      <Routes>
        <Route path="/" element={<Intro />} />
        <Route path="/intro" element={<Intro />} />
        <Route path="/main" element={<Main />} />
      </Routes>
    </>
  )
}

function App() {
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.1,
      smoothWheel: true,
      touchMultiplier: 1.2,
    })

    let rafId = 0
    const raf = (time) => {
      lenis.raf(time)
      rafId = requestAnimationFrame(raf)
    }
    rafId = requestAnimationFrame(raf)

    return () => {
      cancelAnimationFrame(rafId)
      lenis.destroy()
    }
  }, [])

  return (
    <BrowserRouter>
      <AppLayout />
    </BrowserRouter>
  )
}

export default App