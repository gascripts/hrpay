"use client";

export function LoadingSpinner({
  size = "md",
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const ringSize =
    size === "sm" ? "w-7 h-7" : size === "lg" ? "w-14 h-14" : "w-11 h-11";
  const coreSize =
    size === "sm" ? "w-2.5 h-2.5" : size === "lg" ? "w-5 h-5" : "w-4 h-4";
  const dotSize =
    size === "sm" ? "w-1.5 h-1.5" : size === "lg" ? "w-2.5 h-2.5" : "w-2 h-2";

  return (
    <div className={`flex flex-col items-center justify-center gap-3 py-8 ${className}`}>
      <div className={`relative flex items-center justify-center ${ringSize}`}>
        <span className="absolute inset-0 rounded-full border-4 border-sky-400/25 border-t-sky-500 animate-spin" />
        <span className={`${coreSize} rounded-full bg-gradient-to-br from-[#17C3D4] to-[#0284C7] animate-pulse`} />
      </div>
      <div className="flex items-center gap-1.5">
        <span className={`${dotSize} rounded-full bg-cyan-400 animate-bounce [animation-delay:-0.3s]`} />
        <span className={`${dotSize} rounded-full bg-sky-500 animate-bounce [animation-delay:-0.15s]`} />
        <span className={`${dotSize} rounded-full bg-indigo-500 animate-bounce`} />
      </div>
    </div>
  );
}
