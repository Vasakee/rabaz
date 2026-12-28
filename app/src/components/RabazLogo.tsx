import React from "react";

interface RabazLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  className?: string;
}

export function RabazLogo({
  size = "md",
  showWordmark = true,
  className = "",
}: RabazLogoProps) {
  const iconDims =
    size === "sm" ? "h-6 w-6" : size === "lg" ? "h-9 w-9" : "h-7 w-7";
  const textSize =
    size === "sm"
      ? "text-base"
      : size === "lg"
        ? "text-2xl"
        : "text-[1.25rem]";

  return (
    <span className={`inline-flex items-center gap-2 select-none ${className}`}>
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDims} shrink-0`}
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="10" fill="#047857" />
        {/* Stylized geometric R + split payment orbital rail */}
        <path
          d="M11 25.5V11.5C11 10.9477 11.4477 10.5 12 10.5H19.2C22.4 10.5 24.5 12.35 24.5 15.1C24.5 17.55 22.85 19.25 20.3 19.65L25.2 25.5H20.85L16.55 20H14.5V25.5H11Z"
          fill="#FFFFFF"
        />
        <path
          d="M14.5 13.5V17H18.8C20.25 17 21.1 16.25 21.1 15.25C21.1 14.2 20.25 13.5 18.8 13.5H14.5Z"
          fill="#047857"
        />
        {/* Orbital accent node representing autonomous Stellar settlement */}
        <circle cx="26.5" cy="11.2" r="2.2" fill="#6EE7B7" />
      </svg>
      {showWordmark && (
        <span
          className={`font-display font-bold tracking-[-0.035em] ${textSize} leading-none`}
        >
          rabaz
        </span>
      )}
    </span>
  );
}
