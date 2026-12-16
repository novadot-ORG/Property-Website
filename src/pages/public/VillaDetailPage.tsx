import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bath,
  BedDouble,
  Building2,
  Cctv,
  Check,
  Clock,
  Compass,
  Home,
  Laptop,
  Layers,
  MapPin,
  Refrigerator,
  Shield,
  Sparkles,
  Star,
  Trees,
  Tv,
  Users,
  UtensilsCrossed,
  WashingMachine,
  Wifi,
  Wind,
} from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { useVillaBySlug, useVillas } from '@/features/properties/useVillas';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';
import { Button } from '@/components/ui/Button';
import {
  createGuestReview,
  deleteGuestReview,
  getGuestSession,
  getPublicReviews,
  type VillaReviewRecord,
} from '@/services/api/auth.api';

const PLACE_OFFERS = [
  { icon: Trees, label: 'Park view' },
  { icon: UtensilsCrossed, label: 'Kitchen' },
  { icon: Wifi, label: 'Wifi' },
  { icon: Laptop, label: 'Dedicated workspace' },
  { icon: Tv, label: 'TV' },
  { icon: WashingMachine, label: 'Washing machine' },
  { icon: Bath, label: 'Bath' },
  { icon: Wind, label: 'Hairdryer' },
  { icon: Refrigerator, label: 'Fridge' },
  { icon: Cctv, label: 'Exterior security cameras on property' },
] as const;

function Stars({ value, className = 'h-4 w-4' }: { value: number; className?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Rated ${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={
            star <= Math.round(value)
              ? `${className} fill-[#A85E1A] text-[#9A5A17]`
              : `${className} text-[#5B4632]/30`
          }
          aria-hidden="true"
        />
      ))}
    </span>
  );
}
import { PageHead } from '@/components/common/PageHead';
import { StickyBookingPanel } from '@/components/property/StickyBookingPanel';
import { VillaCard } from '@/components/property/VillaCard';
import { VillaShowcaseVideo } from '@/components/property/VillaShowcaseVideo';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';

export function VillaDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: villa, isLoading } = useVillaBySlug(slug);
  const { villas } = useVillas();
  const [dbReviews, setDbReviews] = useState<VillaReviewRecord[]>([]);
  const [dbAverage, setDbAverage] = useState(0);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewHover, setReviewHover] = useState(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<string | null>(null);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const guestSession = getGuestSession();

  const loadReviews = async () => {
    if (!villa) return;
    const res = await getPublicReviews(villa.id);
    setDbReviews(res.reviews);
    setDbAverage(res.average);
  };

  useEffect(() => {
    if (!villa) return;
    setDbReviews([]);
    setDbAverage(0);
    setReviewsLoading(true);
    let cancelled = false;
    getPublicReviews(villa.id)
      .then((res) => {
        if (!cancelled) {
          setDbReviews(res.reviews);
          setDbAverage(res.average);
        }
      })
      .catch(() => {
        // Static reviews below still render if the live list cannot be loaded.
      })
      .finally(() => {
        if (!cancelled) setReviewsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [villa]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!villa || !guestSession) return;
    if (!reviewBody.trim()) {
      setReviewError('Please write a few words about your stay.');
      return;
    }
    setReviewSubmitting(true);
    setReviewError(null);
    setReviewSuccess(null);
    try {
      const res = await createGuestReview(guestSession.token, {
        property_id: villa.id,
        rating: reviewRating,
        title: reviewTitle.trim() || undefined,
        body: reviewBody.trim(),
      });
      setReviewTitle('');
      setReviewBody('');
      setReviewRating(5);
      setReviewSuccess(
        res.updated ? 'Your review has been updated — thank you.' : 'Thank you — your review has been published below.'
      );
      await loadReviews();
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : ((err as { message?: string } | null)?.message ?? 'Unable to submit your review. Please try again.')
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!guestSession) return;
    setDeletingReviewId(reviewId);
    try {
      await deleteGuestReview(guestSession.token, reviewId);
      setConfirmDeleteReviewId(null);
      setReviewSuccess('Your review has been deleted.');
      setReviewError(null);
      await loadReviews();
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : ((err as { message?: string } | null)?.message ?? 'Unable to delete your review.')
      );
    } finally {
      setDeletingReviewId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="h-[50vh] animate-pulse bg-[#E7E3DA]" />
      </div>
    );
  }

  if (!villa) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-24">
        <EmptyState
          title="Residence Not Found"
          description="The requested villa may have been moved or is undergoing private seasonal curation."
          action={
            <Link
              to={ROUTES.villas}
              className="bg-[#171916] px-6 py-3 text-xs font-medium tracking-[0.12em] uppercase text-[#F7F5EF]"
            >
              Return to Collection
            </Link>
          }
        />
      </div>
    );
  }

  const similarVillas = villas.filter((v) => v.id !== villa.id).slice(0, 2);
  const hasDbReviews = dbReviews.length > 0;
  const displayAverage = hasDbReviews ? dbAverage : villa.rating;
  const displayCount = hasDbReviews ? dbReviews.length : villa.reviewCount;

  return (
    <>
      <PageHead
        title={`${villa.name} — ${villa.region} | AUREVA`}
        description={villa.shortDescription}
        canonicalPath={ROUTES.villaDetail(villa.slug)}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Title & Key Metadata */}
        <div className="flex flex-col justify-between gap-6 border-b border-[#E7E3DA] pb-8 lg:flex-row lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="charcoal">{villa.region}</Badge>
              <Badge tone="stone">{villa.propertyType}</Badge>
            </div>
            <h1 className="mt-3 font-editorial text-4xl font-normal text-[#171916] sm:text-6xl">
              {villa.name}
            </h1>
            <p className="mt-2 flex items-center gap-2 text-sm text-[#343832]">
              <MapPin className="h-4 w-4 text-[#C6A46A]" aria-hidden="true" />
              {villa.location}
            </p>
          </div>
        </div>

        {/* Cinematic Space-by-Space Animated Villa Film */}
        <div className="mt-8">
          <VillaShowcaseVideo villaName={villa.name} images={villa.gallery} />
        </div>

        {/* Main Content + Sticky Booking Panel */}
        <div className="mt-12 grid gap-12 lg:grid-cols-12">
          <div className="min-w-0 space-y-12 lg:col-span-8">
            {/* Capacity Bar */}
            <div className="grid grid-cols-3 gap-4 border-y border-[#E7E3DA] py-6">
              <div className="flex items-center gap-3">
                <Users className="h-5 w-5 text-[#C6A46A]" aria-hidden="true" />
                <div>
                  <p className="text-xs uppercase tracking-[0.1em] text-[#858B78]">Guests</p>
                  <p className="font-medium text-[#171916]">Up to {villa.maxGuests}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <BedDouble className="h-5 w-5 text-[#C6A46A]" aria-hidden="true" />
                <div>
                  <p className="text-xs uppercase tracking-[0.1em] text-[#858B78]">Bedrooms</p>
                  <p className="font-medium text-[#171916]">{villa.bedrooms} Suites</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Bath className="h-5 w-5 text-[#C6A46A]" aria-hidden="true" />
                <div>
                  <p className="text-xs uppercase tracking-[0.1em] text-[#858B78]">Bathrooms</p>
                  <p className="font-medium text-[#171916]">{villa.bathrooms} Baths</p>
                </div>
              </div>
            </div>

            {/* Overview */}
            <section>
              <h2 className="flex items-center gap-2.5 font-editorial text-3xl text-[#171916]">
                <Home className="h-6 w-6 text-[#9A5A17]" aria-hidden="true" />
                The Residence
              </h2>
              <p className="mt-4 font-sans text-base leading-relaxed text-[#343832]">{villa.tagline}</p>
              <p className="mt-4 font-sans text-base leading-relaxed text-[#343832]">
                {villa.fullDescription}
              </p>

              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {villa.highlights.map((highlight) => (
                  <li key={highlight} className="flex items-start gap-2.5 font-sans text-sm text-[#171916]">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#C6A46A]" aria-hidden="true" />
                    <span>{highlight}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Amenities */}
            <section className="border-t border-[#E7E3DA] pt-10">
              <h2 className="flex items-center gap-2.5 font-editorial text-3xl text-[#171916]">
                <Sparkles className="h-6 w-6 text-[#9A5A17]" aria-hidden="true" />
                Key Amenities
              </h2>
              <div className="mt-5 flex flex-wrap gap-2.5">
                {villa.amenities.map((amenity) => (
                  <span
                    key={amenity}
                    className="border border-[#E7E3DA] bg-[#FFFFFF] px-4 py-2 text-xs font-medium tracking-[0.06em] uppercase text-[#171916]"
                  >
                    {amenity}
                  </span>
                ))}
              </div>
            </section>

            {/* What this place offers */}
            <section className="border-t border-[#E7E3DA] pt-10">
              <h2 className="font-editorial text-3xl text-[#171916]">What this place offers</h2>
              <div className="mt-6 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {PLACE_OFFERS.map(({ icon: Icon, label }) => (
                  <div key={label} className="flex items-center gap-3.5 text-sm text-[#171916]">
                    <Icon className="h-5 w-5 shrink-0 text-[#5B4632]" strokeWidth={1.75} aria-hidden="true" />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Rooms & Floors */}
            <section className="border-t border-[#E7E3DA] pt-10">
              <h2 className="flex items-center gap-2.5 font-editorial text-3xl text-[#171916]">
                <Layers className="h-6 w-6 text-[#9A5A17]" aria-hidden="true" />
                Rooms &amp; Floors
              </h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {villa.rooms.map((room) => (
                  <div key={room.id} className="border border-[#E7E3DA] bg-[#FFFFFF] p-5">
                    <p className="text-[11px] font-medium tracking-[0.12em] uppercase text-[#858B78]">
                      {room.floor}
                    </p>
                    <h3 className="mt-1 font-editorial text-xl text-[#171916]">{room.name}</h3>
                    <p className="mt-2 text-sm text-[#343832]">{room.description}</p>
                    {room.bedConfiguration && (
                      <p className="mt-2 text-xs font-medium text-[#C6A46A]">
                        {room.bedConfiguration}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Policies, Check-in, Accessibility & Nearby */}
            <section className="grid gap-8 border-t border-[#E7E3DA] pt-10 sm:grid-cols-2">
              <div>
                <h3 className="flex items-center gap-2 font-editorial text-2xl text-[#171916]">
                  <Clock className="h-4 w-4 text-[#C6A46A]" aria-hidden="true" />
                  Arrival &amp; House Rules
                </h3>
                <p className="mt-3 text-sm text-[#343832]">
                  Check-in from <strong>{villa.checkInTime}</strong> · Check-out by{' '}
                  <strong>{villa.checkOutTime}</strong>
                </p>
                <ul className="mt-3 space-y-1.5 text-sm text-[#343832]">
                  {villa.houseRules.map((rule) => (
                    <li key={rule}>• {rule}</li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="flex items-center gap-2 font-editorial text-2xl text-[#171916]">
                  <Shield className="h-4 w-4 text-[#C6A46A]" aria-hidden="true" />
                  Policies &amp; Accessibility
                </h3>
                <p className="mt-3 text-sm text-[#343832]">{villa.cancellationPolicy}</p>
                <p className="mt-3 text-sm text-[#343832]">{villa.accessibilityNotes}</p>
              </div>
            </section>

            {/* Nearby */}
            <section className="border-t border-[#E7E3DA] pt-10">
              <h2 className="flex items-center gap-2.5 font-editorial text-3xl text-[#171916]">
                <Compass className="h-6 w-6 text-[#9A5A17]" aria-hidden="true" />
                Nearby
              </h2>
              <ul className="mt-4 grid gap-2 text-sm text-[#343832] sm:grid-cols-2">
                {villa.nearbyAttractions.map((place) => (
                  <li key={place}>• {place}</li>
                ))}
              </ul>
            </section>

            {/* Guest Reviews */}
            <section className="border-t border-[#E7E3DA] pt-10">
              <h2 className="flex items-center gap-2.5 font-editorial text-3xl text-[#171916]">
                <Star className="h-6 w-6 text-[#9A5A17]" aria-hidden="true" />
                Guest Impressions
              </h2>
              {(hasDbReviews || import.meta.env.DEV) && <div className="mt-4 flex flex-wrap items-center gap-3">
                <span className="font-sans text-3xl font-semibold text-[#171916]">
                  {hasDbReviews ? displayAverage.toFixed(1) : displayAverage.toFixed(2)}
                </span>
                <Stars value={displayAverage} className="h-5 w-5" />
                <span className="text-sm text-[#5B4632]">
                  {displayCount} verified guest review{displayCount === 1 ? '' : 's'}
                </span>
              </div>}

              <div className="mt-6 space-y-4">
                {reviewsLoading && !hasDbReviews ? (
                  <p className="text-sm text-[#5B4632]">Loading reviews…</p>
                ) : hasDbReviews ? (
                  dbReviews.map((rev) => (
                    <div key={rev.id} className="border border-[#E7E3DA] bg-[#FFFFFF] p-6">
                      <div className="flex items-center justify-between gap-3">
                        <Stars value={rev.rating} />
                        <span className="text-xs text-[#858B78]">{formatDateDdMmYyyy(rev.created_at)}</span>
                      </div>
                      {rev.title && (
                        <p className="mt-2 text-base font-medium text-[#171916]">“{rev.title}”</p>
                      )}
                      <p className="mt-2 font-sans text-sm leading-relaxed text-[#343832]">{rev.body}</p>
                      <div className="mt-4 flex items-center justify-between gap-3">
                        <p className="text-xs uppercase tracking-[0.1em] text-[#858B78]">{rev.guest_name}</p>
                        {guestSession && rev.is_own &&
                          (confirmDeleteReviewId === rev.id ? (
                            <span className="inline-flex items-center gap-2 text-xs">
                              <span className="font-medium text-red-700">Delete review?</span>
                              <button
                                type="button"
                                disabled={deletingReviewId === rev.id}
                                onClick={() => handleDeleteReview(rev.id)}
                                className="rounded bg-red-700 px-2 py-1 font-semibold text-white disabled:opacity-50"
                              >
                                {deletingReviewId === rev.id ? 'Deleting…' : 'Yes, Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteReviewId(null)}
                                className="rounded border border-[#E7E3DA] px-2 py-1 text-[#5B4632]"
                              >
                                Keep
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReviewId(rev.id)}
                              className="text-xs font-medium text-red-700 hover:underline"
                            >
                              Delete review
                            </button>
                          ))}
                      </div>
                    </div>
                  ))
                ) : import.meta.env.DEV && villa.reviews.length > 0 ? (
                  villa.reviews.map((rev) => (
                    <div key={rev.id} className="border border-[#E7E3DA] bg-[#FFFFFF] p-6">
                      <Stars value={rev.rating} />
                      <p className="mt-2 font-sans text-base font-medium text-[#171916]">“{rev.title}”</p>
                      <p className="mt-2 font-sans text-sm leading-relaxed text-[#343832]">{rev.comment}</p>
                      <p className="mt-4 text-xs uppercase tracking-[0.1em] text-[#858B78]">
                        {rev.guestName} · {rev.location} · {rev.stayDate}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[#5B4632]">
                    No guest reviews yet — be the first to share your stay.
                  </p>
                )}
              </div>

              {guestSession ? (
                <form
                  onSubmit={handleSubmitReview}
                  className="mt-8 rounded-2xl border border-[#EAE0D0] bg-[#FAF6EE] p-6"
                >
                  <h3 className="font-sans text-base font-semibold text-[#171916]">Share your stay</h3>
                  <p className="mt-1 text-xs text-[#5B4632]">
                    Only guests who completed a stay at {villa.name} can review it.
                  </p>
                  <div className="mt-4 flex items-center gap-1" aria-label="Your rating">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
                        onMouseEnter={() => setReviewHover(star)}
                        onMouseLeave={() => setReviewHover(0)}
                        onClick={() => setReviewRating(star)}
                        className="p-0.5"
                      >
                        <Star
                          className={
                            star <= (reviewHover || reviewRating)
                              ? 'h-6 w-6 fill-[#A85E1A] text-[#9A5A17]'
                              : 'h-6 w-6 text-[#5B4632]/30'
                          }
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-sm font-medium text-[#171916]">{reviewHover || reviewRating}/5</span>
                  </div>
                  <input
                    type="text"
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="Review headline (optional)"
                    aria-label="Review headline"
                    className="mt-4 w-full border border-[#EAE0D0] bg-white px-3 py-2.5 text-sm text-[#241B13] placeholder:text-[#5B4632]/55 focus:border-[#5B4632]"
                  />
                  <textarea
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    rows={4}
                    placeholder="How was your stay? Cleanliness, comfort, service…"
                    aria-label="Your review"
                    className="mt-3 w-full border border-[#EAE0D0] bg-white px-3 py-2.5 text-sm text-[#241B13] placeholder:text-[#5B4632]/55 focus:border-[#5B4632]"
                  />
                  {reviewError && (
                    <p role="alert" className="mt-3 text-xs font-medium text-red-700">
                      {reviewError}
                    </p>
                  )}
                  {reviewSuccess && (
                    <p role="status" className="mt-3 text-xs font-medium text-emerald-800">
                      {reviewSuccess}
                    </p>
                  )}
                  <Button type="submit" variant="primary" size="md" className="mt-4 w-full sm:w-auto" isLoading={reviewSubmitting}>
                    Submit Review
                  </Button>
                </form>
              ) : (
                <div className="mt-8 rounded-2xl border border-[#EAE0D0] bg-[#FAF6EE] p-6 text-center">
                  <p className="text-sm font-medium text-[#171916]">Stayed at {villa.name}?</p>
                  <p className="mt-1 text-xs text-[#5B4632]">Sign in to share your rating and review.</p>
                  <Link
                    to={`${ROUTES.login}?redirect=${encodeURIComponent(`/villas/${villa.slug}`)}`}
                    className="mt-4 inline-block bg-[#171916] px-6 py-3 text-xs font-medium tracking-[0.12em] uppercase text-[#F7F5EF]"
                  >
                    Sign In to Review
                  </Link>
                </div>
              )}
            </section>
          </div>

          <div className="min-w-0 lg:col-span-4">
            <StickyBookingPanel villa={villa} />
          </div>
        </div>

        {/* Similar Properties */}
        {similarVillas.length > 0 && (
          <section className="mt-20 border-t border-[#E7E3DA] pt-16">
            <h2 className="flex items-center gap-2.5 font-editorial text-3xl text-[#171916]">
              <Building2 className="h-6 w-6 text-[#9A5A17]" aria-hidden="true" />
              Similar Residences
            </h2>
            <div className="mt-8 grid gap-8 md:grid-cols-2">
              {similarVillas.map((v) => (
                <VillaCard key={v.id} villa={v} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Mobile Sticky Bottom Bar */}
      <div className="fixed right-0 bottom-0 left-0 z-30 flex items-center justify-between border-t border-[#E7E3DA] bg-[#FFFFFF] px-4 py-3 shadow-lg lg:hidden">
        <div>
          <p className="font-editorial text-xl text-[#171916]">
            {formatCurrencyGbp(villa.nightlyRateGbp)}
            <span className="font-sans text-xs text-[#858B78]"> / night</span>
          </p>
          <p className="text-[11px] text-[#858B78]">Min. {villa.minimumNights} nights</p>
        </div>
        <a
          href="#booking-checkin"
          className="bg-[#171916] px-5 py-2.5 text-xs font-medium tracking-[0.12em] uppercase text-[#F7F5EF]"
        >
          Request Stay
        </a>
      </div>

    </>
  );
}
