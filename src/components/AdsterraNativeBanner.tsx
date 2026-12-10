import React, { useEffect, useRef } from 'react';

export const AdsterraNativeBanner: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    container.innerHTML = '';

    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.src = 'https://bicea.org/21/0678f97f23afaad76454ffd4f4aa62ed';
    container.appendChild(script);

    const divContainer = document.createElement('div');
    divContainer.id = 'container-0678f97f23afaad76454ffd4f4aa62ed';
    container.appendChild(divContainer);

    return () => {
      container.innerHTML = '';
    };
  }, []);

  return (
    <div className="momi-card rounded-2xl p-4 my-4 shadow-lg border momi-border overflow-hidden">
      <span className="text-[10px] uppercase tracking-wider momi-muted mb-2 block font-mono-tabular">Sponsored Content</span>
      <div ref={containerRef} />
    </div>
  );
};
