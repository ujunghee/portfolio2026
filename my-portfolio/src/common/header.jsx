import { useEffect } from "react";
import gsap from "gsap";
import { Observer } from "gsap/observer";



function Header() {
  useEffect(() => {
    gsap.to('.header__logo a', {
      duration: 1,
      y:0,
      opacity: 1,
      ease: 'power2.inOut',
    });
  }, []);
  
  useEffect(() => {
    gsap.to('.header__menu button', {
      duration: 1,
      y:0,
      opacity: 1,
      ease: 'power2.inOut',
    });
  }, []);
  return (
    <div className="header padding-16-w flex align-center justify-between padding-16-t padding-16-b fixed top-0 left-0 right-0 z-index-100">
      <div className="header__logo">
        <a href="/main" className="Body5-R-12 color-gray-900 cursor-pointer text-no-underline">yujeonghee</a>
      </div>
      <div className="header__menu">
        <button on type="button" className="menu-btn Body5-R-12 color-gray-900 border-none bg-none cursor-pointer padding-10-w">[menu]</button>
      </div>
    </div>
  )
}

export default Header;