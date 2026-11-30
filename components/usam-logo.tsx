/* The USAM logo is a fixed image from public/brand. It is never redrawn or traced. */
const LOGOS = {
  nav: { src: "/brand/usam-navigation-logo.png", w: 1000, h: 559 },
  full: { src: "/brand/usam-logo.png", w: 900, h: 491 },
} as const;

export type UsamLogoVariant = keyof typeof LOGOS;

/** Width follows the file's aspect ratio, so the image never stretches. */
export function logoSize(variant: UsamLogoVariant, height: number) {
  const l = LOGOS[variant];
  return { width: Math.round((height * l.w) / l.h), height };
}

export function UsamLogo({ variant = "nav", height = 36 }: { variant?: UsamLogoVariant; height?: number }) {
  const { width } = logoSize(variant, height);
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={"usam-logo usam-logo-" + variant} src={LOGOS[variant].src} alt="USAM" width={width} height={height} decoding="async" />;
}
