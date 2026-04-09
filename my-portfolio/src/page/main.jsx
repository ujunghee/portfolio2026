import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Observer } from "gsap/observer";
import '../css/main.css'

gsap.registerPlugin(Observer);

function Main() {
  const mainRef = useRef(null);
  const imageTrackRef = useRef(null);
  const currentIndexRef = useRef(0);
  const isAnimatingRef = useRef(false);
  const [activeProjectIndex, setActiveProjectIndex] = useState(0);

  const projects = [
    { number: "01", title: "one", image: "/images/project-01.jpg" },
    { number: "02", title: "two", image: "/images/project-02.jpg" },
    { number: "03", title: "three", image: "/images/project-03.jpg" },
  ];
  const projectCount = projects.length;
  const baseIndex = projectCount;
  const loopProjects = [...projects, ...projects, ...projects];

  useEffect(() => {
    if (currentIndexRef.current === 0) {
      currentIndexRef.current = baseIndex;
    }

    const ctx = gsap.context(() => {
      const getStepHeight = () => window.innerHeight * 0.5;
      const getTrackY = (index) => -getStepHeight() * index;
      const getNormalizedIndex = (index) => {
        const normalized = (index - baseIndex) % projectCount;
        return normalized < 0 ? normalized + projectCount : normalized;
      };

      gsap.set(imageTrackRef.current, { y: getTrackY(currentIndexRef.current) });
      setActiveProjectIndex(getNormalizedIndex(currentIndexRef.current));

      const move = (direction) => {
        if (isAnimatingRef.current) return;
        isAnimatingRef.current = true;

        const nextIndex = currentIndexRef.current + direction;
        gsap.to(imageTrackRef.current, {
          y: getTrackY(nextIndex),
          duration: 1,
          ease: "power2.out",
          onComplete: () => {
            currentIndexRef.current = nextIndex;
            if (currentIndexRef.current < baseIndex) {
              currentIndexRef.current += projectCount;
            } else if (currentIndexRef.current >= baseIndex + projectCount) {
              currentIndexRef.current -= projectCount;
            }

            const resetY = getTrackY(currentIndexRef.current);
            gsap.set(imageTrackRef.current, { y: resetY });
            setActiveProjectIndex(getNormalizedIndex(currentIndexRef.current));
            isAnimatingRef.current = false;
          },
        });
      };

      const observer = Observer.create({
        target: mainRef.current,
        type: "wheel,touch,pointer",
        preventDefault: true,
        wheelSpeed: 1,
        tolerance: 10,
        onDown: () => move(1),
        onUp: () => move(-1),
      });

      const onResize = () => {
        const resetY = getTrackY(currentIndexRef.current);
        gsap.set(imageTrackRef.current, { y: resetY });
      };
      window.addEventListener("resize", onResize);

      return () => {
        observer.kill();
        window.removeEventListener("resize", onResize);
      };
    }, mainRef);

    return () => ctx.revert();
  }, [projectCount, baseIndex]);

  useEffect(() => {
    const tl = gsap.timeline();
    tl.to('.main__panel, .main__info', {
      duration: 1,
      opacity: 1,
      ease: 'power2.inOut',
    })
    .to('.bg-grd', {
      duration: 1,
      opacity: 1,
      ease: 'power2.inOut',
    }, "-=0.7") // overlap for smoothness
    .to('.deg-bg-grd', {
      duration: 1,
      opacity: 1,
      ease: 'power2.inOut',
    }, "<"); // overlap for smoothness

    return () => tl.kill();
  }, []);


  return (
    <section className="main" ref={mainRef}>
      <div className="bg-grd"></div>
      <div className="main__pin">
        <div className="main__viewport">
          <div className="main__track" ref={imageTrackRef}>
            {loopProjects.map((project, index) => (
              <div className="main__panel flex flex-column align-center justify-center" key={`image-${project.number}-${index}`}>
                <div className="main__scroll-item-card">
                  <div className="main__scroll-item-thumb">
                    <img src={project.image} alt={project.title} className="main__scroll-item-image" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="main__info">
        <div className="main__info-number">
          <span className="Body2-M-16 color-gray-900">{projects[activeProjectIndex].number}</span>
        </div>
        <div className="main__info-title">
         <p className="Body2-M-16 color-gray-900">{projects[activeProjectIndex].title}</p>
        </div>
      </div>
      <div className="deg-bg-grd"></div>
    </section>
  );
}

export default Main;