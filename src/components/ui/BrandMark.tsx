import React from "react";

export function BrandMark({
  size = "md",
  inverted = false,
}: {
  size?: "sm" | "md" | "lg";
  inverted?: boolean;
}) {
  const iconDim = size === "sm" ? 30 : size === "lg" ? 44 : 36;
  const textClass =
    size === "sm" ? "text-[17px]" : size === "lg" ? "text-[26px]" : "text-[20px]";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="relative flex items-center justify-center rounded-xl shrink-0"
        style={{
          width: iconDim,
          height: iconDim,
          background: "linear-gradient(142deg, #07291e 0%, #0b5d44 65%, #114c3c 100%)",
          border: "1px solid rgba(212, 175, 106, 0.45)",
          boxShadow: "0 4px 14px rgba(7, 41, 30, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.18)",
        }}
      >
        <svg
          width={Math.round(iconDim * 0.6)}
          height={Math.round(iconDim * 0.6)}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" stroke="#D4AF6A" strokeWidth="1.5" strokeOpacity="0.92" />
          <path d="M12 6.2L15 12L12 17.8L9 12L12 6.2Z" fill="#F2EFE9" />
          <circle cx="12" cy="12" r="1.2" fill="#0B5D44" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={`font-editorial font-semibold tracking-tight ${textClass}`}
          style={{ color: inverted ? "#F2EFE9" : "var(--text)" }}
        >
          Trip<span style={{ color: inverted ? "#D4AF6A" : "var(--accent)" }}>Mate</span>
        </span>
      </div>
    </div>
  );
}
