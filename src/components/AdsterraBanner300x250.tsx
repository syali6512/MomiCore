import React, { useEffect, useRef } from 'react';

export const AdsterraBanner300x250: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    container.innerHTML = '';

    const optionsScript = document.createElement('script');
    optionsScript.type = 'text/javascript';
    optionsScript.text = `
      window.atOptions = {
        'key' : 'aa42e344f3bfd7c0d069dbe98cf12677',
        'format' : 'iframe',
        'height' : 250,
        'width' : 300,
        'params' : {}
      };
    `;
    container.appendChild(optionsScript);

    const invokeScript = document.createElement('script');
    invokeScript.type = 'text/javascript';
    invokeScript.async = true;
    invokeScript.setAttribute('data-cfasync', 'false');
    invokeScript.src = 'https://bicea.org/22/aa42e344f3bfd7c0d069dbe98cf12677';
    container.appendChild(invokeScript);

    return () => {
      container.innerHTML = '';
    };
  }, []);

  return (
    <div className="flex flex-col items-center justify-center p-4 momi-card rounded-2xl my-4 overflow-hidden shadow-lg border momi-border">
      <span className="text-[10px] uppercase tracking-wider momi-muted mb-2 font-mono-tabular">Sponsored Partner</span>
      <div ref={containerRef} className="flex justify-center items-center min-h-[250px] min-w-[300px]" />
    </div>
  );
};
