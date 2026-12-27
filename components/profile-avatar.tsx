'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

type ProfileAvatarProps = {
  src: string | null;
  name: string;
  size: number;
  alt?: string;
  className: string;
  fallbackClassName: string;
};

export function ProfileAvatar({ src, name, size, alt, className, fallbackClassName }: ProfileAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [src]);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';

  return src && !imageFailed
    ? <Image src={src} alt={alt ?? `${name} profile`} width={size} height={size} unoptimized className={className} onError={() => setImageFailed(true)} />
    : <span aria-label={alt ?? `${name} initials`} className={fallbackClassName}>{initials}</span>;
}
