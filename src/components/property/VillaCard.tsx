import { Link } from 'react-router-dom';
import { BedDouble, Bath, Star, Users } from 'lucide-react';
import type { Villa } from '@/types/property';
import { ROUTES } from '@/constants/routes';
import { formatCurrencyGbp } from '@/utils/format';
import { LuxuryImage } from '@/components/common/LuxuryImage';
import { Badge } from '@/components/ui/Badge';

export interface VillaCardProps {
  villa: Villa;
}

export function VillaCard({ villa }: VillaCardProps) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] shadow-[0_10px_30px_-10px_rgba(36,27,19,0.12)] transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-[#5B4632] hover:shadow-[0_22px_45px_-12px_rgba(36,27,19,0.22)]">
      <Link to={ROUTES.villaDetail(villa.slug)} className="relative block overflow-hidden">
        <LuxuryImage
          src={villa.heroImage}
          alt={`${villa.name} in ${villa.location}`}
          aspectClassName="aspect-[16/11]"
          className="transition-transform duration-700 group-hover:scale-[1.03]"
        />
        <div className="absolute top-4 left-4 flex flex-wrap gap-2">
          <Badge tone="charcoal">{villa.region}</Badge>
          {villa.moodBoard && (
            <Badge tone="gold">{villa.moodBoard.country} · {villa.moodBoard.style}</Badge>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium tracking-[0.14em] uppercase text-[#9A5A17]">
              {villa.location} · {villa.propertyType}
            </p>
            <h3 className="mt-1.5 font-editorial text-2xl font-normal text-[#241B13]">
              <Link
                to={ROUTES.villaDetail(villa.slug)}
                className="hover:text-[#9A5A17] transition-colors"
              >
                {villa.name}
              </Link>
            </h3>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#5B4632]">From</p>
            <p className="font-editorial text-xl text-[#241B13]">
              {formatCurrencyGbp(villa.nightlyRateGbp)}
              <span className="font-sans text-xs text-[#5B4632]"> / night</span>
            </p>
          </div>
        </div>

        <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[#5B4632]">
          {villa.shortDescription}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-[#EAE0D0] pt-4 text-xs text-[#5B4632]">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-[#9A5A17]" aria-hidden="true" />
            Up to {villa.maxGuests} guests
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BedDouble className="h-3.5 w-3.5 text-[#9A5A17]" aria-hidden="true" />
            {villa.bedrooms} bedrooms
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Bath className="h-3.5 w-3.5 text-[#9A5A17]" aria-hidden="true" />
            {villa.bathrooms} baths
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Star className="h-3.5 w-3.5 fill-[#A85E1A] text-[#9A5A17]" aria-hidden="true" />
            <span className="font-semibold text-[#241B13]">{villa.rating.toFixed(2)}</span> ({villa.reviewCount}{' '}
            reviews)
          </span>
        </div>
      </div>
    </article>
  );
}
