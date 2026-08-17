/*
 * Design: Industrial Brutalism - Road Map Page
 * PURPOSE: Interactive Google Map showing all IBEW local union hall locations.
 * Pins are clickable and show info windows with key details.
 * Uses the built-in MapView component with geocoding from addresses.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { MapView } from "@/components/Map";
import { useLocalsData, type LocalData } from "@/hooks/useLocalsData";
import {
  MapPin,
  Zap,
  Search,
  X,
  ExternalLink,
  Phone,
  Briefcase,
  Loader2,
} from "lucide-react";

// Pre-geocoded coordinates will be cached in localStorage
const CACHE_KEY = "ibew-geocode-cache-v1";

function loadCache(): Record<string, { lat: number; lng: number }> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveCache(cache: Record<string, { lat: number; lng: number }>) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

function getGeocodableAddress(local: LocalData): string {
  if (local.address) {
    // Clean up multiline addresses
    return local.address.replace(/\n/g, ", ").trim();
  }
  // Fallback to city, state
  return `${local.city}, ${local.state}`;
}

export default function RoadMap() {
  const { data, loading } = useLocalsData();
  const [mapReady, setMapReady] = useState(false);
  const [geocodingProgress, setGeocodingProgress] = useState(0);
  const [geocodingTotal, setGeocodingTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedLocal, setSelectedLocal] = useState<LocalData | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const geocodeCacheRef = useRef(loadCache());

  const handleMapReady = useCallback(
    (map: google.maps.Map) => {
      mapRef.current = map;
      setMapReady(true);
    },
    []
  );

  // Place markers using database coordinates
  useEffect(() => {
    if (!mapReady || !mapRef.current || data.length === 0) return;

    const map = mapRef.current;
    const infoWindow = new google.maps.InfoWindow();
    infoWindowRef.current = infoWindow;

    // Clear existing markers
    markersRef.current.forEach((m) => (m.map = null));
    markersRef.current = [];

    // Place all markers using database coordinates
    data.forEach((local) => {
      if (local.lat && local.lng) {
        const pos = {
          lat: parseFloat(local.lat),
          lng: parseFloat(local.lng),
        };
        placeMarker(map, local, pos, infoWindow);
      }
    });

    setGeocodingTotal(0); // No geocoding needed
    setGeocodingProgress(0);

    return () => {
      infoWindow.close();
    };
  }, [mapReady, data]);

  function placeMarker(
    map: google.maps.Map,
    local: LocalData,
    position: { lat: number; lng: number },
    infoWindow: google.maps.InfoWindow
  ) {
    // Create custom pin element
    const pinEl = document.createElement("div");
    pinEl.style.cssText = `
      background: #f59e0b;
      color: #000;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 2px;
      border: 1px solid #000;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 2px 4px rgba(0,0,0,0.5);
    `;
    pinEl.textContent = `#${local.localNumber}`;

    const marker = new google.maps.marker.AdvancedMarkerElement({
      map,
      position,
      content: pinEl,
      title: `IBEW Local ${local.localNumber} - ${local.city}, ${local.state}`,
    });

    marker.addListener("click", () => {
      const jobBoardUrl = extractFirstUrl(local.jobBoard);
      const content = `
        <div style="font-family: 'Space Grotesk', sans-serif; max-width: 320px; padding: 4px;">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
            <div style="background: #f59e0b; color: #000; padding: 4px 10px; font-weight: 700; font-size: 16px;">
              #${local.localNumber}
            </div>
            <div>
              <div style="font-weight: 600; font-size: 14px;">${local.city}</div>
              <div style="color: #888; font-size: 12px;">${local.state}</div>
            </div>
          </div>
          ${local.address ? `<div style="font-size: 12px; color: #666; margin-bottom: 6px;">📍 ${local.address.replace(/\n/g, ", ")}</div>` : ""}
          ${local.phone ? `<div style="font-size: 12px; margin-bottom: 4px;"><a href="tel:${local.phone.replace(/[^0-9+]/g, "")}" style="color: #f59e0b;">📞 ${local.phone}</a></div>` : ""}
          ${local.bookSignReq ? `<div style="font-size: 11px; margin-bottom: 4px;"><strong>Book Sign:</strong> ${local.bookSignReq}</div>` : ""}
          ${local.website ? `<div style="margin-top: 8px;"><a href="${local.website.startsWith("http") ? local.website : "https://" + local.website}" target="_blank" style="color: #f59e0b; font-size: 12px;">🌐 Website ↗</a></div>` : ""}
          ${jobBoardUrl ? `<div style="margin-top: 4px;"><a href="${jobBoardUrl}" target="_blank" style="color: #f59e0b; font-size: 12px;">💼 Job Board ↗</a></div>` : ""}
        </div>
      `;
      infoWindow.setContent(content);
      infoWindow.open(map, marker);
      setSelectedLocal(local);
    });

    markersRef.current.push(marker);
  }

  // Search and fly to a local
  const handleSearch = useCallback(() => {
    if (!searchQuery.trim() || !mapRef.current) return;
    const q = searchQuery.trim().toLowerCase();
    const match = data.find(
      (d) =>
        d.localNumber.toString() === q ||
        d.city.toLowerCase().includes(q) ||
        d.state.toLowerCase().includes(q)
    );
    if (match && match.lat && match.lng) {
      const pos = {
        lat: parseFloat(match.lat),
        lng: parseFloat(match.lng),
      };
      mapRef.current.panTo(pos);
      mapRef.current.setZoom(10);
      setSelectedLocal(match);
      // Trigger info window
      const marker = markersRef.current.find((m) =>
        m.title?.includes(`Local ${match.localNumber}`)
      );
      if (marker && infoWindowRef.current) {
        const jobBoardUrl = extractFirstUrl(match.jobBoard);
        const content = `
          <div style="font-family: 'Space Grotesk', sans-serif; max-width: 320px; padding: 4px;">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
              <div style="background: #f59e0b; color: #000; padding: 4px 10px; font-weight: 700; font-size: 16px;">
                #${match.localNumber}
              </div>
              <div>
                <div style="font-weight: 600; font-size: 14px;">${match.city}</div>
                <div style="color: #888; font-size: 12px;">${match.state}</div>
              </div>
            </div>
            ${match.address ? `<div style="font-size: 12px; color: #666; margin-bottom: 6px;">📍 ${match.address.replace(/\n/g, ", ")}</div>` : ""}
            ${match.phone ? `<div style="font-size: 12px; margin-bottom: 4px;"><a href="tel:${match.phone.replace(/[^0-9+]/g, "")}" style="color: #f59e0b;">📞 ${match.phone}</a></div>` : ""}
            ${match.bookSignReq ? `<div style="font-size: 11px; margin-bottom: 4px;"><strong>Book Sign:</strong> ${match.bookSignReq}</div>` : ""}
            ${match.website ? `<div style="margin-top: 8px;"><a href="${match.website.startsWith("http") ? match.website : "https://" + match.website}" target="_blank" style="color: #f59e0b; font-size: 12px;">🌐 Website ↗</a></div>` : ""}
            ${jobBoardUrl ? `<div style="margin-top: 4px;"><a href="${jobBoardUrl}" target="_blank" style="color: #f59e0b; font-size: 12px;">💼 Job Board ↗</a></div>` : ""}
          </div>
        `;
        infoWindowRef.current.setContent(content);
        infoWindowRef.current.open(mapRef.current, marker);
      }
    }
  }, [searchQuery, data]);

  return (
    <div className="min-h-screen bg-neutral-950">
      {/* Header */}
      <div className="border-b border-amber-400/30 bg-neutral-950">
        <div className="px-4 md:px-8 py-4">
          <div className="flex items-center gap-3 mb-1">
            <MapPin className="w-6 h-6 text-amber-400" />
            <h1
              className="text-2xl md:text-3xl text-white tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              ROAD MAP
            </h1>
          </div>
          <p
            className="text-amber-400/60 text-xs md:text-sm ml-9"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            ALL IBEW LOCAL UNION HALL LOCATIONS
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-neutral-950 border-b border-amber-400/30 px-4 md:px-8 py-3">
        <div className="flex items-center gap-3 max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/50" />
            <input
              type="text"
              placeholder="Search Local #, city, or state..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="w-full bg-neutral-900 border border-amber-400/30 text-white pl-10 pr-10 py-2 text-sm focus:border-amber-400/60 focus:outline-none transition-colors placeholder:text-neutral-700"
              style={{ fontFamily: "var(--font-mono)" }}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-400/50 hover:text-amber-400"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={handleSearch}
            className="px-4 py-2 bg-amber-400 text-black text-xs uppercase tracking-wider font-bold hover:bg-amber-300 transition-colors"
          >
            Find
          </button>
        </div>

        {/* Geocoding progress - removed, using database coordinates now */}
      </div>

      {/* Map */}
      <div className="relative">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-neutral-950/80">
            <div className="flex items-center gap-3">
              <Zap className="w-6 h-6 text-amber-400 animate-pulse" />
              <span
                className="text-amber-400/70 text-sm"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Loading local union data...
              </span>
            </div>
          </div>
        )}
        <MapView
          className="w-full h-[calc(100vh-180px)] min-h-[500px]"
          initialCenter={{ lat: 39.8283, lng: -98.5795 }}
          initialZoom={4}
          onMapReady={handleMapReady}
        />
      </div>

      {/* Selected Local Info Bar */}
      {selectedLocal && (
        <div className="fixed bottom-0 left-0 right-0 bg-neutral-950 border-t border-amber-400/40 px-4 md:px-8 py-3 z-50">
          <div className="flex items-center gap-4 max-w-4xl mx-auto">
            <div
              className="bg-amber-400 text-black px-3 py-1 font-bold text-lg shrink-0"
              style={{ fontFamily: "var(--font-display)" }}
            >
              #{selectedLocal.localNumber}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-white text-sm font-semibold truncate">
                {selectedLocal.city}, {selectedLocal.state}
              </div>
              <div
                className="text-amber-400/60 text-xs truncate"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {selectedLocal.bookSignReq || "No sign info"}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {selectedLocal.phone && (
                <a
                  href={`tel:${selectedLocal.phone.replace(/[^0-9+]/g, "")}`}
                  className="flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider bg-amber-400/10 text-amber-400 border border-amber-400/30 hover:bg-amber-400 hover:text-black transition-colors"
                >
                  <Phone className="w-3 h-3" />
                  <span className="hidden sm:inline">Call</span>
                </a>
              )}
              {selectedLocal.website && (
                <a
                  href={
                    selectedLocal.website.startsWith("http")
                      ? selectedLocal.website
                      : `https://${selectedLocal.website}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-wider bg-amber-400/10 text-amber-400 border border-amber-400/30 hover:bg-amber-400 hover:text-black transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span className="hidden sm:inline">Website</span>
                </a>
              )}
              <button
                onClick={() => setSelectedLocal(null)}
                className="p-1 text-amber-400/50 hover:text-amber-400 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function extractFirstUrl(text: string): string | null {
  if (!text) return null;
  const t = text.trim();
  if (t.startsWith("http://") || t.startsWith("https://")) return t.split(/[\s,)]/)[0];
  if (t.startsWith("www.")) return `https://${t.split(/[\s,)]/)[0]}`;
  const match = t.match(/(https?:\/\/[^\s,)]+|www\.[^\s,)]+)/);
  if (match) return match[0].startsWith("www.") ? `https://${match[0]}` : match[0];
  return null;
}
