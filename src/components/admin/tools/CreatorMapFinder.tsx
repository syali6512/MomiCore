import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Search,
  Loader2,
  ExternalLink,
  Navigation,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { ownerFetch } from '../../../lib/ownerAuth';

interface GroundedPlace {
  name: string;
  placeId?: string;
  url?: string;
  reviewSnippets: string[];
}

interface GroundedSource {
  title: string;
  uri: string;
}

interface ResolvedCoords {
  lat: number;
  lng: number;
  address?: string;
}

interface FinderResponse {
  summary: string;
  places: GroundedPlace[];
  sources: GroundedSource[];
}

const DEFAULT_CENTER = { lat: 37.7749, lng: -122.4194 };
const QUICK_QUERIES = [
  'Film and photography studios in Lahore',
  'Coworking spaces with podcast booths in Dubai',
  'Creator meetup coffee shops with outlets in London',
];

const MapBoundsSync: React.FC<{
  points: Array<{ lat: number; lng: number }>;
  focusPoint: { lat: number; lng: number } | null;
}> = ({ points, focusPoint }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (focusPoint) {
      map.panTo(focusPoint);
      map.setZoom(14);
      return;
    }
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(13);
    } else if (points.length > 1) {
      let north = -90;
      let south = 90;
      let east = -180;
      let west = 180;
      for (const pt of points) {
        if (pt.lat > north) north = pt.lat;
        if (pt.lat < south) south = pt.lat;
        if (pt.lng > east) east = pt.lng;
        if (pt.lng < west) west = pt.lng;
      }
      map.fitBounds({ north, south, east, west }, 56);
    }
  }, [map, points, focusPoint]);

  return null;
};

const PlaceCoordsResolver: React.FC<{
  places: GroundedPlace[];
  onResolved: (resolved: Record<string, ResolvedCoords>) => void;
}> = ({ places, onResolved }) => {
  const placesLib = useMapsLibrary('places');
  const resolvedIdsRef = useRef<Record<string, boolean>>({});
  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;

  const placeIdsKey = useMemo(
    () =>
      places
        .map(p => p.placeId || '')
        .filter(Boolean)
        .sort()
        .join(','),
    [places]
  );

  useEffect(() => {
    if (!placesLib || !placeIdsKey) return;
    const ids = placeIdsKey
      .split(',')
      .filter(Boolean)
      .filter(id => !resolvedIdsRef.current[id])
      .slice(0, 10);

    if (ids.length === 0) return;

    let cancelled = false;
    ids.forEach(id => {
      resolvedIdsRef.current[id] = true;
    });

    (async () => {
      const next: Record<string, ResolvedCoords> = {};
      for (const id of ids) {
        if (cancelled) return;
        try {
          const place = new placesLib.Place({ id });
          await place.fetchFields({ fields: ['location', 'formattedAddress'] });
          if (place.location) {
            next[id] = {
              lat: place.location.lat(),
              lng: place.location.lng(),
              address: place.formattedAddress || undefined,
            };
          }
        } catch (err: any) {
          const msg = String(err?.message || '');
          if (/OverQuota|RESOURCE_EXHAUSTED|Quota/i.test(msg)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            break;
          }
        }
      }
      if (!cancelled && Object.keys(next).length > 0) {
        onResolvedRef.current(next);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [placesLib, placeIdsKey]);

  return null;
};

export const CreatorMapFinder: React.FC = () => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FinderResponse | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [coordsByPlaceId, setCoordsByPlaceId] = useState<Record<string, ResolvedCoords>>({});
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setError('Location access was denied. You can still search by city name.');
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const runSearch = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      setError('Enter a city, neighborhood, or studio type to search.');
      return;
    }
    setLoading(true);
    setError(null);
    setSelectedKey(null);
    try {
      const payload: { query: string; latitude?: number; longitude?: number } = { query: trimmed };
      if (userCoords) {
        payload.latitude = userCoords.lat;
        payload.longitude = userCoords.lng;
      }
      const res = await ownerFetch('/api/admin/tools/maps-find', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429 || data?.code === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setError(data?.error || 'Maps grounding quota reached. Please try again later.');
        return;
      }
      if (!res.ok) {
        setError(data?.error || 'Could not complete location search right now.');
        return;
      }
      setResult({
        summary: String(data?.summary || ''),
        places: Array.isArray(data?.places) ? data.places : [],
        sources: Array.isArray(data?.sources) ? data.sources : [],
      });
    } catch {
      setError('Network error while searching Google Maps. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  const pinnedPlaces = useMemo(() => {
    const list = result?.places || [];
    return list
      .map((place, index) => {
        const key = place.placeId || place.url || `${place.name}-${index}`;
        const coords = place.placeId ? coordsByPlaceId[place.placeId] : undefined;
        return { key, place, coords };
      })
      .filter((item): item is { key: string; place: GroundedPlace; coords: ResolvedCoords } =>
        Boolean(item.coords)
      );
  }, [result, coordsByPlaceId]);

  const mapPoints = useMemo(() => {
    const pts = pinnedPlaces.map(p => ({ lat: p.coords.lat, lng: p.coords.lng }));
    if (pts.length === 0 && userCoords) pts.push(userCoords);
    return pts;
  }, [pinnedPlaces, userCoords]);

  const focusPoint = useMemo(() => {
    if (!selectedKey) return null;
    const hit = pinnedPlaces.find(p => p.key === selectedKey);
    return hit ? { lat: hit.coords.lat, lng: hit.coords.lng } : null;
  }, [pinnedPlaces, selectedKey]);

  const selectedPin = pinnedPlaces.find(p => p.key === selectedKey) || null;

  return (
    <div className="space-y-4">
      {/* Search bar */}
      <form
        onSubmit={handleSubmit}
        className="momi-card rounded-2xl p-4 space-y-3 border border-[#d89756]/30"
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#cbbba2]" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search studios, podcast booths, filming spots, or creator cafes..."
              className="w-full min-h-[42px] rounded-xl border border-[#d89756]/30 bg-[#0f0307] pl-9 pr-3 text-xs text-[#fff4df] placeholder-[#8f7b6a] focus:border-[#eeb97a] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locating}
              className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap ${
                userCoords
                  ? 'border-[#34d399]/60 bg-[#063326] text-[#a7f3d0]'
                  : 'border-[#d89756]/30 bg-[#1a060c] text-[#f7e7c4] hover:border-[#eeb97a]/60'
              }`}
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Navigation className="h-3.5 w-3.5" />
              )}
              <span>{userCoords ? 'Location Set' : 'Use Location'}</span>
            </button>
            <button
              type="submit"
              disabled={loading}
              className="mc-btn-copper min-h-[42px] rounded-xl px-4 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Find Spots</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_QUERIES.map(example => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setQuery(example);
                void runSearch(example);
              }}
              className="rounded-lg border border-[#d89756]/20 bg-[#16050a] px-2.5 py-1 text-[11px] text-[#cbbba2] hover:border-[#eeb97a]/50 hover:text-[#fff4df]"
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Map + Grounded results */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-[#d89756]/35 bg-[#120408]">
          {apiKey ? (
            <div className="h-[380px] sm:h-[440px] w-full">
              <APIProvider apiKey={apiKey}>
                <GoogleMap
                  defaultCenter={userCoords || DEFAULT_CENTER}
                  defaultZoom={userCoords ? 12 : 4}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  gestureHandling="greedy"
                  className="h-full w-full"
                >
                  <PlaceCoordsResolver
                    places={result?.places || []}
                    onResolved={resolved =>
                      setCoordsByPlaceId(prev => ({ ...prev, ...resolved }))
                    }
                  />
                  <MapBoundsSync points={mapPoints} focusPoint={focusPoint} />

                  {userCoords && (
                    <AdvancedMarker position={userCoords} title="Your location">
                      <Pin background="#063326" borderColor="#6ee7b7" glyphColor="#ecfdf5" />
                    </AdvancedMarker>
                  )}

                  {pinnedPlaces.map(item => (
                    <AdvancedMarker
                      key={item.key}
                      position={{ lat: item.coords.lat, lng: item.coords.lng }}
                      title={item.place.name}
                      onClick={() => setSelectedKey(item.key)}
                    >
                      <Pin
                        background={selectedKey === item.key ? '#eeb97a' : '#470819'}
                        borderColor="#eeb97a"
                        glyphColor={selectedKey === item.key ? '#1b080d' : '#fff4df'}
                      />
                    </AdvancedMarker>
                  ))}

                  {selectedPin && (
                    <InfoWindow
                      position={{ lat: selectedPin.coords.lat, lng: selectedPin.coords.lng }}
                      onCloseClick={() => setSelectedKey(null)}
                    >
                      <div className="max-w-[220px] space-y-1 p-0.5 text-zinc-900">
                        <p className="text-xs font-bold">{selectedPin.place.name}</p>
                        {selectedPin.coords.address && (
                          <p className="text-[11px] text-zinc-600">{selectedPin.coords.address}</p>
                        )}
                        {selectedPin.place.url && (
                          <a
                            href={selectedPin.place.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                          >
                            <span>Open in Google Maps</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </InfoWindow>
                  )}
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            <div className="flex h-[380px] sm:h-[440px] flex-col items-center justify-center p-6 text-center space-y-2">
              <MapPin className="h-8 w-8 text-[#eeb97a]" />
              <h3 className="text-sm font-bold text-[#fff4df]">Google Maps Key Not Loaded</h3>
              <p className="max-w-sm text-xs text-[#cbbba2]">
                Grounded place search still runs below, and the interactive map will display once{' '}
                <code className="font-mono text-[#eeb97a]">VITE_GOOGLE_MAPS_API_KEY</code> is available.
              </p>
            </div>
          )}
        </div>

        {/* Grounded results panel */}
        <div className="lg:col-span-5 flex flex-col gap-3 max-h-[440px] overflow-y-auto pr-1">
          {!result && !loading && (
            <div className="momi-card rounded-2xl border border-[#d89756]/25 p-5 text-xs text-[#cbbba2] space-y-2">
              <div className="flex items-center gap-2 text-[#eeb97a] font-semibold">
                <MapPin className="h-4 w-4" />
                <span>Grounded Location Discovery</span>
              </div>
              <p className="leading-relaxed">
                Search for real production studios, coworking venues, podcast booths, or creator meetup cafes. Every result and link comes directly from live Google Maps grounding.
              </p>
            </div>
          )}

          {loading && (
            <div className="momi-card rounded-2xl border border-[#d89756]/25 p-8 flex flex-col items-center justify-center gap-2 text-xs text-[#cbbba2]">
              <Loader2 className="h-5 w-5 animate-spin text-[#eeb97a]" />
              <span>Scouting live Google Maps locations...</span>
            </div>
          )}

          {result && !loading && (
            <>
              <div className="momi-card rounded-2xl border border-[#d89756]/25 p-4 space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#eeb97a]">
                  Scout Summary
                </p>
                <p className="text-xs leading-relaxed text-[#f2e8da] whitespace-pre-line">
                  {result.summary}
                </p>
              </div>

              {result.places.length === 0 ? (
                <div className="rounded-2xl border border-[#d89756]/20 bg-[#150509] p-4 text-xs text-[#cbbba2]">
                  No specific Google Maps place entries were returned. Try naming a city or neighborhood.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {result.places.map((place, index) => {
                    const key = place.placeId || place.url || `${place.name}-${index}`;
                    const resolved = place.placeId ? coordsByPlaceId[place.placeId] : undefined;
                    const isActive = selectedKey === key;
                    return (
                      <div
                        key={key}
                        onClick={() => {
                          if (resolved) setSelectedKey(key);
                        }}
                        className={`rounded-2xl border p-3.5 transition ${
                          resolved ? 'cursor-pointer' : ''
                        } ${
                          isActive
                            ? 'border-[#eeb97a] bg-[#2c0913]'
                            : 'border-[#d89756]/25 bg-[#16050a] hover:border-[#eeb97a]/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#fff4df] truncate">
                              {place.name}
                            </p>
                            {resolved?.address && (
                              <p className="mt-0.5 text-[11px] text-[#cbbba2] line-clamp-1">
                                {resolved.address}
                              </p>
                            )}
                          </div>
                          {place.url && (
                            <a
                              href={place.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={e => e.stopPropagation()}
                              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#34d399]/40 bg-[#063326] px-2 py-1 text-[10px] font-semibold text-[#a7f3d0] hover:brightness-110"
                            >
                              <span>Maps</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                        {place.reviewSnippets.length > 0 && (
                          <p className="mt-2 border-l-2 border-[#d89756]/45 pl-2.5 text-[11px] italic text-[#d8c7b2] line-clamp-2">
                            “{place.reviewSnippets[0]}”
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {result.sources.length > 0 && (
                <div className="rounded-xl border border-[#d89756]/20 bg-[#120408] p-3 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                    Sources
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {result.sources.map(src => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#eeb97a] hover:underline"
                      >
                        <span className="max-w-[180px] truncate">{src.title}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
