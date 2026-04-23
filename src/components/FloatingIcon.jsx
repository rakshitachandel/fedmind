export default function FloatingIcon() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute left-10 top-12 h-24 w-24 rounded-full bg-white/10 blur-2xl" />
      <div className="absolute right-12 top-24 h-36 w-36 rounded-full bg-cyan-300/20 blur-3xl" />
      <div className="absolute bottom-10 left-1/3 h-28 w-28 rounded-full bg-indigo-300/20 blur-3xl" />
    </div>
  );
}
