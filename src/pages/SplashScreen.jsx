export default function SplashScreen() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-linear-to-br from-teal-500 via-cyan-500 to-indigo-600 text-white">
      <div className="rounded-[28px] border border-white/15 bg-white/10 px-8 py-10 shadow-2xl backdrop-blur-xl">
        <div className="mb-4 h-14 w-14 animate-spin rounded-full border-4 border-white/30 border-t-white" />
        <h1 className="text-2xl font-bold">Loading FedMind...</h1>
        <p className="mt-2 text-sm text-white/75">Preparing your private mental health workspace.</p>
      </div>
    </div>
  );
}
