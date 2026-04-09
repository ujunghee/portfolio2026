import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import gsap from "gsap";

function Intro() {
  const navigate = useNavigate();

  useEffect(() => {
    gsap.to('.intro__text-span', {
      duration: 1,
      y: 0,
      ease: 'power2.inOut',
      stagger: {
        amount: 0.1,
        from: 'start',
      },
    });
    gsap.to('.intro__counter-item-number', {
      duration: .5,
      y: 0,
      ease: 'power2.inOut',
      stagger: {
        from: 'start',
      },
    });
  }, []);
  
  const [count, setCount] = useState(0);


  // 카운터 이벤트 useEffect
  useEffect(() => {
    let current = 0;
    const interval = setInterval(() => {
      current += 1;
      setCount(current);
      if (current >= 100) {
        clearInterval(interval);
        setTimeout(() => {
          navigate("/main");
        }, 2500);
        gsap.to('.intro', {
          duration: 2,
          opacity:0,
          ease: 'power2.inOut',
        });
      }
    }, 25);
  
    return () => clearInterval(interval);
  }, [navigate]);
  

  return (
    <div className="intro height-100vh" >
      <div className="intro__text width-100-per height-100-per flex align-center justify-center gap-2">
        <div className="intro__text-item flex flex-column gap-2 height-20 overflow-hidden">
          <span className="intro__text-span Body5-R-12 color-white">2026</span>
        </div>
        <div className="intro__text-item flex flex-column gap-2 height-20 overflow-hidden">
          <span className="intro__text-span Body5-R-12 color-white">ujeonghee</span>
        </div>
        <div className="intro__text-item flex flex-column gap-2 height-20 overflow-hidden">
          <span className="intro__text-span Body5-R-12 color-white">portfolio</span>
        </div>
      </div>

      {/* counter */}
      <div className="intro__counter absolute top-16 right-20">
        <div className="intro__counter-item">
          <span className="intro__counter-item-number Body2-R-16 color-white">
            {count}
          </span>
        </div>
      </div>
 
    </div>
  )
}
export default Intro;