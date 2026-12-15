import { useState, type ImgHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

export interface LuxuryImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  aspectClassName?: string;
  eager?: boolean;
}

export function LuxuryImage({
  src,
  alt,
  aspectClassName = 'aspect-[4/3]',
  eager = false,
  className,
  ...props
}: LuxuryImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const resolvedSrc = src && !src.startsWith('http') ? encodeURI(src) : src;

  return (
    <div className={cn('relative overflow-hidden bg-[#E7E3DA]', aspectClassName)}>
      {!failed ? (
        <img
          src={resolvedSrc}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding={eager ? 'sync' : 'async'}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            'h-full w-full object-cover transition-all duration-700',
            loaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.01]',
            className
          )}
          {...props}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#E7E3DA] p-6 text-center">
          <span className="font-editorial text-lg text-[#343832]">{alt}</span>
        </div>
      )}
    </div>
  );
}
