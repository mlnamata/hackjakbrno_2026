import React from "react";

interface ClinicFlowLogoProps {
  className?: string;
  showWordmark?: boolean;
  variant?: "light" | "dark";
}

export function ClinicFlowIcon({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      fill="none"
      className={className}
      aria-label="ClinicFlow"
    >
      <rect width="512" height="512" rx="104" fill="#1E4BB8" />
      <path
        d="M 68 286 L 116 286 L 144 220 L 172 286 L 216 140 L 260 378 L 298 286 L 444 286"
        stroke="#FFFFFF"
        strokeWidth="26"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M 344 153 Q 349 173 369 178 Q 349 183 344 203 Q 339 183 319 178 Q 339 173 344 153 Z" fill="#FFFFFF" />
      <path d="M 388 131 Q 391.5 144.5 405 148 Q 391.5 151.5 388 165 Q 384.5 151.5 371 148 Q 384.5 144.5 388 131 Z" fill="#FFFFFF" />
      <path d="M 388 192 Q 391 203 402 206 Q 391 209 388 220 Q 385 209 374 206 Q 385 203 388 192 Z" fill="#FFFFFF" />
    </svg>
  );
}

export function ClinicFlowLogo({
  className = "",
  showWordmark = true,
  variant = "light",
}: ClinicFlowLogoProps) {
  const textColor = variant === "dark" ? "text-white" : "text-[#0E1A33]";
  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      <ClinicFlowIcon className="w-10 h-10 shrink-0" />
      {showWordmark && (
        <span className={`font-bold text-2xl tracking-tight ${textColor}`}>
          ClinicFlow
        </span>
      )}
    </div>
  );
}
