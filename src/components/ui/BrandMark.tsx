import React from "react";

export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const iconDim = size === "sm" ? 28 : size === "lg" ? 42 : 34;
  const textClass =
    size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="relative flex items-center justify-center rounded-xl shadow-sm shrink-0"
        style={{
          width: iconDim,
          height: iconDim,
          background: "linear-gradient(135deg, #059669 0%, #0e7490 100%)",
        }}
      >
        <svg
          width={Math.round(iconDim * 0.6)}
          height={Math.round(iconDim * 0.6)}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" stroke="white" strokeWidth="1.8" strokeOpacity="0.9" />
          <path d="M12 6.5L15.2 12L12 17.5L8.8 12L12 6.5Z" fill="#ecfdf5" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span className={`font-display font-bold tracking-tight ${textClass}`} style={{ color: "var(--text)" }}>
          Trip <span style={{ color: "var(--accent)" }}>Expense Manager</span>
        </span>
      </div>
    </div>
  );
}
