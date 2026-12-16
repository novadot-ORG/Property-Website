import { Check, X } from 'lucide-react';
import { MANOR_HOTSPOTS, MANOR_SPACES } from '@/data/ashbourneManorSpaces';
import { VILLAS_DATA } from '@/data/villas';
import { useManorStore } from '@/stores/useManorStore';
import { StickyBookingPanel } from '@/components/property/StickyBookingPanel';
import { LuxuryImage } from '@/components/common/LuxuryImage';

const ASHBOURNE = VILLAS_DATA[0]!;

export function ManorModals() {
  const selectedHotspotId = useManorStore((s) => s.selectedHotspotId);
  const setSelectedHotspotId = useManorStore((s) => s.setSelectedHotspotId);
  const activeModal = useManorStore((s) => s.activeModal);
  const setActiveModal = useManorStore((s) => s.setActiveModal);
  const navigateToSpace = useManorStore((s) => s.navigateToSpace);
  const currentSpaceId = useManorStore((s) => s.currentSpaceId);

  const activeHotspot = MANOR_HOTSPOTS.find((h) => h.id === selectedHotspotId);

  return (
    <>
      {/* 1. Minimal Translucent Hotspot Info Panel (keeps 3D visible behind it) */}
      {activeHotspot && (
        <div
          role="dialog"
          aria-label={activeHotspot.title}
          className="fixed top-24 right-4 z-30 w-[calc(100%-2rem)] max-w-sm border border-[#C6A46A]/50 bg-[#171916]/85 p-6 text-[#F7F5EF] shadow-2xl backdrop-blur-md sm:right-8"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-medium tracking-[0.18em] uppercase text-[#C6A46A]">
                {activeHotspot.subtitle}
              </p>
              <h3 className="mt-1 font-editorial text-2xl text-[#F7F5EF]">
                {activeHotspot.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedHotspotId(null)}
              aria-label="Close information panel"
              className="p-1 text-[#F7F5EF]/75 hover:text-[#C6A46A] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#F7F5EF]/85">
            {activeHotspot.description}
          </p>
          {activeHotspot.dimensions && (
            <p className="mt-3 text-xs tracking-[0.1em] uppercase text-[#C6A46A]">
              Dimensions: {activeHotspot.dimensions}
            </p>
          )}
          <ul className="mt-4 space-y-1.5 border-t border-[#FFFFFF]/15 pt-4 text-xs text-[#F7F5EF]/90">
            {activeHotspot.features.map((f) => (
              <li key={f} className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-[#C6A46A]" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 2. Interactive Floor Plan Modal */}
      {activeModal === 'floorplan' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ashbourne Manor Floor Plan"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#171916]/75 p-4 backdrop-blur-sm"
          onClick={() => setActiveModal('none')}
        >
          <div
            className="max-h-[88vh] w-full max-w-4xl overflow-y-auto border border-[#E7E3DA] bg-[#F7F5EF] p-6 text-[#171916] sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E7E3DA] pb-4">
              <div>
                <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#858B78]">
                  Architectural Navigation
                </p>
                <h2 className="font-editorial text-3xl text-[#171916]">
                  Ashbourne Manor Floor Plan
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close floor plan"
                className="p-2 text-[#171916] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {MANOR_SPACES.map((space) => {
                const isCurrent = space.id === currentSpaceId;
                return (
                  <button
                    key={space.id}
                    type="button"
                    onClick={() => navigateToSpace(space.id)}
                    className={`border p-4 text-left transition-colors cursor-pointer ${
                      isCurrent
                        ? 'border-[#C6A46A] bg-[#171916] text-[#F7F5EF]'
                        : 'border-[#E7E3DA] bg-[#FFFFFF] text-[#171916] hover:border-[#171916]'
                    }`}
                  >
                    <p
                      className={`text-[10px] font-medium tracking-[0.14em] uppercase ${
                        isCurrent ? 'text-[#C6A46A]' : 'text-[#858B78]'
                      }`}
                    >
                      {space.order}. {space.floorLabel}
                    </p>
                    <p className="mt-1 font-editorial text-xl">{space.name}</p>
                    {space.dimensions && (
                      <p className="mt-1 text-xs opacity-75">{space.dimensions}</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. Photographic Gallery Modal (Also serves as 3D Fallback) */}
      {activeModal === 'gallery' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ashbourne Manor Gallery"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#171916]/80 p-4 backdrop-blur-sm"
          onClick={() => setActiveModal('none')}
        >
          <div
            className="max-h-[88vh] w-full max-w-5xl overflow-y-auto border border-[#E7E3DA] bg-[#F7F5EF] p-6 text-[#171916] sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E7E3DA] pb-4">
              <div>
                <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#858B78]">
                  Architectural Photography
                </p>
                <h2 className="font-editorial text-3xl text-[#171916]">
                  Ashbourne Manor Gallery
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close gallery"
                className="p-2 text-[#171916] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-2">
              {MANOR_SPACES.map((space) => (
                <div key={space.id} className="border border-[#E7E3DA] bg-[#FFFFFF]">
                  <LuxuryImage
                    src={space.photoUrl}
                    alt={space.name}
                    aspectClassName="aspect-[16/10]"
                  />
                  <div className="p-4">
                    <p className="text-[10px] font-medium tracking-[0.14em] uppercase text-[#858B78]">
                      {space.floorLabel}
                    </p>
                    <h3 className="mt-1 font-editorial text-2xl">{space.name}</h3>
                    <p className="mt-1 text-xs text-[#343832]">{space.shortDescription}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. About the Manor Modal */}
      {activeModal === 'about' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="About Ashbourne Manor"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#171916]/80 p-4 backdrop-blur-sm"
          onClick={() => setActiveModal('none')}
        >
          <div
            className="max-h-[88vh] w-full max-w-3xl overflow-y-auto border border-[#E7E3DA] bg-[#F7F5EF] p-6 text-[#171916] sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E7E3DA] pb-4">
              <div>
                <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#858B78]">
                  Burford, Oxfordshire
                </p>
                <h2 className="font-editorial text-3xl text-[#171916]">About Ashbourne Manor</h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close about panel"
                className="p-2 text-[#171916] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#343832]">
              <p>{ASHBOURNE.fullDescription}</p>
              <div className="grid grid-cols-3 gap-4 border-y border-[#E7E3DA] py-4 text-center">
                <div>
                  <p className="font-sans text-2xl font-semibold tabular-nums text-[#171916]">{ASHBOURNE.maxGuests}</p>
                  <p className="text-[11px] uppercase tracking-[0.1em]">Guests</p>
                </div>
                <div>
                  <p className="font-sans text-2xl font-semibold tabular-nums text-[#171916]">{ASHBOURNE.bedrooms}</p>
                  <p className="text-[11px] uppercase tracking-[0.1em]">Suites</p>
                </div>
                <div>
                  <p className="font-editorial text-2xl text-[#171916]">42 Acres</p>
                  <p className="text-[11px] uppercase tracking-[0.1em]">Private Estate</p>
                </div>
              </div>
              <ul className="space-y-2">
                {ASHBOURNE.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-2 text-[#171916]">
                    <Check className="h-4 w-4 text-[#C6A46A]" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 5. Book Your Stay Modal */}
      {activeModal === 'booking' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Book Ashbourne Manor"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#171916]/80 p-4 backdrop-blur-sm"
          onClick={() => setActiveModal('none')}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto border border-[#E7E3DA] bg-[#F7F5EF] p-6 text-[#171916]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-editorial text-2xl text-[#171916]">
                Reserve Ashbourne Manor
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close booking panel"
                className="p-1.5 text-[#171916] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <StickyBookingPanel villa={ASHBOURNE} />
          </div>
        </div>
      )}
    </>
  );
}
