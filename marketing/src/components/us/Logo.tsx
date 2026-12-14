/**
 * The Refocus logo: the eye mascot on the brand-blue tile. Same artwork as the
 * dashboard's components/brand/RefocusLogo.tsx and public/icon0.svg.
 */
const LEFT_EYE = "M18 56A16 16 0 0 1 50 56Z";
const RIGHT_EYE = "M50 56A16 16 0 0 1 82 56Z";

export function Logo({
  size = 36,
  className,
  title = "Refocus",
}: {
  size?: number;
  className?: string;
  /** Accessible name; pass "" when a visible label sits next to it. */
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
    >
      <rect width="100" height="100" rx="24" fill="#3B7DD8" />
      <defs>
        <clipPath id="rf-us-logo-eyes">
          <path d={LEFT_EYE} />
          <path d={RIGHT_EYE} />
        </clipPath>
      </defs>
      <g transform="translate(50 50) scale(1.15) translate(-50 -48)">
        <path d={LEFT_EYE} fill="#fff" />
        <path d={RIGHT_EYE} fill="#fff" />
        <g clipPath="url(#rf-us-logo-eyes)">
          <circle cx="35" cy="55" r="9" fill="#0a0a0a" />
          <circle cx="65" cy="55" r="9" fill="#0a0a0a" />
          <circle cx="38" cy="51" r="2.4" fill="#fff" />
          <circle cx="68" cy="51" r="2.4" fill="#fff" />
        </g>
      </g>
    </svg>
  );
}
