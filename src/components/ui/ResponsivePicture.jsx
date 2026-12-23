import React, { useState } from 'react';

export default function ResponsivePicture({
  slug,
  src,
  alt,
  eager = false,
  sizes = '(min-width: 1024px) 33vw, (min-width: 600px) 50vw, 100vw',
  className = ''
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="u-img-fallback" role="img" aria-label={alt || 'Image unavailable'}>
        <strong>[Image Asset Unavailable]</strong>
        <span>{alt || 'Asset missing'}</span>
      </div>
    );
  }

  if (src) {
    return (
      <picture>
        <img
          src={src}
          alt={alt}
          className={className}
          width="800"
          height="600"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(true)}
        />
      </picture>
    );
  }

  const base = `/images/placeholders/${encodeURIComponent(slug || 'motorsport-apex')}`;
  const avifSrcset = `${base}-400w.avif 400w, ${base}-800w.avif 800w, ${base}-1200w.avif 1200w`;
  const webpSrcset = `${base}-400w.webp 400w, ${base}-800w.webp 800w, ${base}-1200w.webp 1200w`;

  return (
    <picture>
      <source type="image/avif" srcSet={avifSrcset} sizes={sizes} />
      <source type="image/webp" srcSet={webpSrcset} sizes={sizes} />
      <img
        src={`${base}-800w.webp`}
        alt={alt}
        className={className}
        width="800"
        height="600"
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </picture>
  );
}
