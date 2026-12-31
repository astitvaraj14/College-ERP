import { useState, useEffect } from 'react';

const CAMPUS_IMAGES = [
  '/dbit-campus-1.jpg',
  '/dbit-campus-2.jpg',
];

/**
 * Shared authentication shell with cross-fading DBIT Bengaluru campus backdrop.
 */
export default function AuthLayout({
  children,
  maxWidthClass = 'max-w-md',
  compactHeader = false,
}) {
  const [bgIndex, setBgIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setBgIndex((prev) => (prev + 1) % CAMPUS_IMAGES.length);
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 flex items-center justify-center p-4">
      {CAMPUS_IMAGES.map((src, idx) => (
        <img
          key={src}
          src={src}
          alt="Don Bosco Institute of Technology, Bengaluru Campus"
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ease-in-out select-none pointer-events-none ${
            idx === bgIndex ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}
      <div className="absolute inset-0 bg-gradient-to-br from-slate-950/70 via-blue-950/55 to-indigo-950/75" />

      <div className={`relative z-10 w-full ${maxWidthClass}`}>
        <div className={`text-center ${compactHeader ? 'mb-6' : 'mb-8'}`}>
          <img
            src="/dbit-logo.png"
            alt="Don Bosco Institute of Technology"
            className={`${
              compactHeader ? 'w-20 h-20 mb-3' : 'w-24 h-24 mb-4'
            } rounded-2xl object-contain bg-white/95 p-1.5 shadow-2xl mx-auto ring-1 ring-white/40`}
          />
          <h1 className={`${compactHeader ? 'text-xl' : 'text-2xl'} font-bold text-white drop-shadow-md`}>
            Autonomous DBIT ERP
          </h1>
          <p className="text-blue-100 text-sm mt-1 drop-shadow">
            Don Bosco Institute of Technology, Bengaluru
          </p>
        </div>

        {children}
      </div>
    </div>
  );
}
