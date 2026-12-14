import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, Play, Quote } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { BRAND } from '@/constants/brand';
import { useVillas } from '@/features/properties/useVillas';
import { CURATED_EXPERIENCES, TESTIMONIALS_DATA } from '@/data/editorial';
import { PageHead } from '@/components/common/PageHead';
import { LuxuryImage } from '@/components/common/LuxuryImage';
import { Reveal } from '@/components/common/Reveal';
import { VillaCard } from '@/components/property/VillaCard';
import { VillaSearchBar } from '@/components/property/VillaSearchBar';

export function HomePage() {
  const { villas } = useVillas();
  const featuredVillas = villas.filter((v) => v.featured).slice(0, 4);
  const walkthroughVideoRef = useRef<HTMLVideoElement>(null);

  // Play the walkthrough video only while it is on screen (saves bandwidth and main-thread work on load).
  useEffect(() => {
    const video = walkthroughVideoRef.current;
    if (!video || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            video.play().catch(() => { });
          } else {
            video.pause();
          }
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <PageHead
        title="AUREVA — Private Villa Collection | Stay Beyond the Ordinary"
        description="Discover 18 curated luxury villas and private estates across the United Kingdom. Direct booking privileges, bespoke concierge, and first-person video walkthroughs."
        canonicalPath={ROUTES.home}
      />

      {/* 1. Full-Screen Cinematic Hero */}
      <section className="relative flex min-h-[88vh] items-end overflow-hidden bg-[#18271D] text-[#F5F0E7]">
        <img
          src="/images/hero/Twilight Villa by the Infinity Pool.png"
          srcSet="//hero/imagesTwilight Villa by the Infinity P800.jpg 800w, /images/hero/sunlit-courtyard-villa-oasis-1200.jpg 1200w, /images/hero/sunlit-courtyard-villa-oasis-1600.jpg 1600w"
          sizes="100vw"
          fetchPriority="high"
          loading="eager"
          decoding="async"
          alt="Sunlit Courtyard Villa Oasis with swimming pool"
          className="aureva-hero-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#18271D]/55 via-[#18271D]/10 to-[#18271D]/15"
        />
        {/* Gold divider between the header and the hero image (homepage only) */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 z-20 h-[3px] bg-gradient-to-r from-transparent via-[#D5B77A] to-transparent shadow-[0_1px_10px_rgba(213,183,122,0.55)]"
        />

        <div className="absolute inset-x-0 top-0 z-10">
          <div className="mx-auto w-full max-w-7xl px-4 pt-20 sm:px-6 sm:pt-24 lg:px-8">
            <p className="inline-block max-w-full rounded-full border border-[#D5B77A]/60 bg-[#18271D]/60 px-6 py-3 text-center font-sans text-xs font-bold tracking-[0.18em] uppercase text-[#EAD9AE] shadow-[inset_0_1px_0_rgba(251,232,172,0.35),0_14px_34px_-14px_rgba(24,39,29,0.65)] backdrop-blur-md ring-1 ring-inset ring-[#FBE8AC]/20 sm:text-base sm:tracking-[0.22em]">
              Private Collection of {BRAND.collectionSize} Residences · United Kingdom
            </p>
          </div>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8 lg:pb-24">
          <div className="flex flex-wrap items-center gap-4">
            <Link
              to={ROUTES.villas}
              className="inline-flex items-center gap-2 bg-gradient-to-br from-[#FBE8AC] via-[#EFAE2E] to-[#C96A0A] px-7 py-4 text-xs font-semibold tracking-[0.14em] uppercase text-[#29251F] shadow-[0_18px_38px_-12px_rgba(201,106,10,0.5)] ring-1 ring-[#FFE9B8]/60 transition-all duration-300 hover:-translate-y-0.5 hover:from-[#FFF3C4] hover:via-[#FFC84D] hover:to-[#E8890C] hover:text-[#29251F] hover:shadow-[0_22px_44px_-12px_rgba(201,106,10,0.55)]"
            >
              <span>Explore the Collection</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Villa Discovery / Search Section */}
      <section className="relative z-20 mx-auto -mt-10 max-w-7xl px-4 sm:px-6 lg:px-8">
        <VillaSearchBar />
      </section>

      {/* 3. Featured Villa Collection */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <Reveal>
          <div className="flex flex-col justify-between gap-6 border-b border-[#DCC8AD] pb-8 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#77644F]">
                The Collection
              </p>
              <h2 className="mt-2 font-editorial text-3xl font-normal text-[#29251F] sm:text-5xl">
                Featured Private Residences
              </h2>
            </div>
            <Link
              to={ROUTES.villas}
              className="inline-flex items-center gap-2 text-xs font-medium tracking-[0.14em] uppercase text-[#18271D] underline decoration-[#D5B77A] underline-offset-8 transition-colors hover:text-[#77644F]"
            >
              View All Residences <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </Reveal>

        <div className="mt-12 grid gap-8 md:grid-cols-2">
          {featuredVillas.map((villa, idx) => (
            <Reveal key={villa.id} delay={idx * 0.06}>
              <VillaCard villa={villa} />
            </Reveal>
          ))}
        </div>
      </section>

      {/* 4. Interactive Video Walkthrough Introduction */}
      <section className="bg-[#18271D] py-20 text-[#F5F0E7] lg:py-28">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <Reveal>
              <div className="inline-flex items-center gap-2 border border-[#D5B77A]/50 bg-[#F5F0E7]/10 px-3 py-1.5 text-[11px] font-medium tracking-[0.16em] uppercase text-[#D5B77A]">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Real-Time 3D Walkthrough
              </div>
              <h2 className="mt-5 font-editorial text-3xl leading-tight font-normal text-[#D5B77A] sm:text-5xl">
                Step Inside Every Suite Before You Arrive.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-[#F5F0E7]/90">
                Static photographs rarely capture how an estate flows from morning orangery to
                garden terrace. AUREVA’s real-time 3D villa exploration lets you walk naturally
                between rooms and floors at your own pace.
              </p>
              <div className="mt-8 flex flex-wrap gap-4">
                <Link
                  to={ROUTES.villaDetail('ashbourne-manor-cotswolds')}
                  className="inline-flex items-center gap-2 bg-gradient-to-br from-[#FBE8AC] via-[#EFAE2E] to-[#C96A0A] px-7 py-4 text-xs font-semibold tracking-[0.14em] uppercase text-[#29251F] shadow-[0_18px_38px_-12px_rgba(201,106,10,0.5)] ring-1 ring-[#FFE9B8]/60 transition-all duration-300 hover:-translate-y-0.5 hover:from-[#FFF3C4] hover:via-[#FFC84D] hover:to-[#E8890C] hover:text-[#29251F] hover:shadow-[0_22px_44px_-12px_rgba(201,106,10,0.55)]"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Explore Ashbourne in 3D</span>
                </Link>
                <Link
                  to={ROUTES.villaDetail('ashbourne-manor-cotswolds')}
                  className="inline-flex items-center gap-2 border border-[#D5B77A]/60 px-6 py-4 text-xs font-medium tracking-[0.12em] uppercase text-[#F5F0E7] transition-colors hover:bg-[#F5F0E7]/10"
                >
                  View Villa Details
                </Link>
              </div>
            </Reveal>
          </div>

          <div className="lg:col-span-6">
            <Reveal delay={0.1}>
              <div className="relative overflow-hidden rounded-2xl border border-[#D5B77A]/35 bg-[#F5F0E7]/10 p-3 shadow-[0_20px_50px_-12px_rgba(24,39,29,0.45)]">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-[#18271D]">
                  <video
                    ref={walkthroughVideoRef}
                    loop
                    muted
                    playsInline
                    preload="none"
                    poster="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=900&q=80"
                    className="h-full w-full object-cover"
                  >
                    <source
                      src="https://videos.pexels.com/video-files/7578552/7578552-uhd_2560_1440_30fps.mp4"
                      type="video/mp4"
                    />
                  </video>
                </div>
                <Link
                  to={ROUTES.villaDetail('ashbourne-manor-cotswolds')}
                  aria-label="Launch Ashbourne Manor 3D exploration"
                  className="absolute inset-0 flex items-center justify-center bg-[#18271D]/20 transition-colors hover:bg-[#18271D]/35"
                >
                  <span className="flex h-16 w-16 items-center justify-center rounded-full border border-[#D5B77A] bg-[#18271D]/85 text-[#D5B77A] shadow-lg transition-transform duration-300 hover:scale-110">
                    <Play className="ml-0.5 h-6 w-6" aria-hidden="true" />
                  </span>
                </Link>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 5. Curated Experiences */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <Reveal>
          <div className="flex flex-col justify-between gap-6 border-b border-[#DCC8AD] pb-8 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#77644F]">
                Bespoke Concierge
              </p>
              <h2 className="mt-2 font-editorial text-3xl font-normal text-[#29251F] sm:text-5xl">
                Curated Experiences
              </h2>
            </div>
            <Link
              to={ROUTES.experiences}
              className="inline-flex items-center gap-2 text-xs font-medium tracking-[0.14em] uppercase text-[#18271D] underline decoration-[#D5B77A] underline-offset-8 transition-colors hover:text-[#77644F]"
            >
              All Experiences <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </Reveal>

        <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {CURATED_EXPERIENCES.map((exp, idx) => (
            <Reveal key={exp.id} delay={idx * 0.05}>
              <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#DCC8AD] bg-[#FFFFFF] shadow-[0_10px_30px_-10px_rgba(24,39,29,0.14)] transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-[#B9975B] hover:shadow-[0_22px_45px_-12px_rgba(24,39,29,0.22)]">
                <LuxuryImage
                  src={exp.image}
                  alt={exp.title}
                  aspectClassName="aspect-[4/5]"
                  className="transition-transform duration-700 group-hover:scale-[1.03]"
                />
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-[#77644F]">
                    {exp.category} · {exp.duration}
                  </p>
                  <h3 className="mt-2 font-editorial text-2xl text-[#29251F]">{exp.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#49372B]">{exp.description}</p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 7. Guest Testimonials */}
      <section className="border-t border-[#DCC8AD] bg-[#F5F0E7] py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="text-center">
              <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#77644F]">
                Guest Reflections
              </p>
              <h2 className="mt-2 font-editorial text-3xl font-normal text-[#29251F] sm:text-5xl">
                Words from Recent Stays
              </h2>
            </div>
          </Reveal>

          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {TESTIMONIALS_DATA.map((item, idx) => (
              <Reveal key={item.id} delay={idx * 0.06}>
                <blockquote className="flex h-full flex-col justify-between rounded-2xl border border-[#DCC8AD] bg-[#FFFFFF] p-8 shadow-[0_10px_30px_-10px_rgba(24,39,29,0.14)] transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-[0_20px_40px_-12px_rgba(24,39,29,0.2)]">
                  <div>
                    <Quote className="h-5 w-5 text-[#B9975B]" aria-hidden="true" />
                    <p className="mt-5 font-editorial text-2xl leading-snug text-[#29251F]">
                      “{item.quote}”
                    </p>
                  </div>
                  <footer className="mt-8 border-t border-[#DCC8AD]/70 pt-4 text-xs text-[#49372B]">
                    <p className="font-medium tracking-[0.06em] uppercase text-[#29251F]">
                      {item.guestName}
                    </p>
                    <p className="mt-1 text-[#77644F]">
                      {item.villaName} · {item.origin}
                    </p>
                  </footer>
                </blockquote>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

    </>
  );
}
