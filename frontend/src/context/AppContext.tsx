"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { State, District } from "@/types";
import { api } from "@/lib/api";
import {
  SupportedLocale,
  SUPPORTED_LANGUAGES,
  StateLanguageInfo,
  getLanguageMeta,
  getStateLanguageByCode,
  inferIndianStateFromCoords,
} from "@/lib/i18n";

export interface UserLocationState {
  lat: number;
  lon: number;
  accuracyM: number | null;
  source: "gps" | "manual";
  updatedAt: string;
}

export type GpsPermissionState = "prompt" | "granted" | "denied" | "unsupported" | "unknown";

interface AppContextType {
  states: State[];
  districts: District[];
  selectedStateId: number | null;
  selectedDistrict: District | null;
  userLocation: UserLocationState | null;
  isLiveGps: boolean;
  gpsPermissionState: GpsPermissionState;
  gpsPromptDismissed: boolean;
  outsidePilotRegion: boolean;
  language: "en" | "hi";
  locale: SupportedLocale;
  autoLanguageByState: boolean;
  detectedStateLanguage: StateLanguageInfo | null;
  languageModalOpen: boolean;
  selectedHazardFilter: string;
  isLocating: boolean;
  locationError: string | null;
  lastUpdated: Date | null;
  setSelectedStateId: (id: number) => void;
  setSelectedDistrict: (district: District | null) => void;
  setManualLocation: (lat: number, lon: number) => void;
  startLiveGps: () => void;
  stopLiveGps: () => void;
  toggleLiveGps: () => void;
  requestGpsAccess: () => Promise<void>;
  dismissGpsPrompt: () => void;
  setLanguage: (lang: "en" | "hi") => void;
  setLocale: (loc: SupportedLocale) => void;
  setAutoLanguageByState: (enabled: boolean) => void;
  applyStateLanguage: (stateInfo: StateLanguageInfo) => void;
  setLanguageModalOpen: (open: boolean) => void;
  setSelectedHazardFilter: (hazard: string) => void;
  detectLocation: () => Promise<void>;
  refreshTimestamp: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);
const USER_LOC_KEY = "cap_user_location";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [states, setStates] = useState<State[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [selectedStateId, setSelectedStateId] = useState<number | null>(null);
  const [selectedDistrict, setSelectedDistrict] = useState<District | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocationState | null>(null);
  const [isLiveGps, setIsLiveGps] = useState(false);
  const [gpsPermissionState, setGpsPermissionState] = useState<GpsPermissionState>("unknown");
  const [gpsPromptDismissed, setGpsPromptDismissed] = useState(false);
  const [outsidePilotRegion, setOutsidePilotRegion] = useState(false);
  const [locale, setLocaleState] = useState<SupportedLocale>("en");
  const [autoLanguageByState, setAutoLanguageByStateState] = useState(false);
  const [languageModalOpen, setLanguageModalOpen] = useState(false);
  const [selectedHazardFilter, setSelectedHazardFilter] = useState<string>("all");
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastResolvedRef = useRef<{ lat: number; lon: number } | null>(null);
  const autoSwitchedStateRef = useRef<string | null>(null);

  useEffect(() => {
    setLastUpdated(new Date());
  }, []);

  const language: "en" | "hi" = locale === "en" ? "en" : "hi";

  const applyHtmlLocale = useCallback((loc: SupportedLocale) => {
    if (typeof document === "undefined") return;
    const meta = getLanguageMeta(loc);
    document.documentElement.lang = loc;
    document.documentElement.dir = meta.rtl ? "rtl" : "ltr";
  }, []);

  const setLocale = useCallback(
    (loc: SupportedLocale) => {
      setLocaleState(loc);
      applyHtmlLocale(loc);
      try {
        localStorage.setItem("cap_preferred_locale", loc);
      } catch {
        /* ignore */
      }
    },
    [applyHtmlLocale]
  );

  const setLanguage = useCallback(
    (lang: "en" | "hi") => {
      setLocale(lang);
    },
    [setLocale]
  );

  const setAutoLanguageByState = useCallback((enabled: boolean) => {
    setAutoLanguageByStateState(enabled);
    autoSwitchedStateRef.current = null;
    try {
      localStorage.setItem("cap_auto_lang_by_state", enabled ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, []);

  const applyStateLanguage = useCallback(
    (stateInfo: StateLanguageInfo) => {
      setLocale(stateInfo.defaultLocale);
      autoSwitchedStateRef.current = stateInfo.code;
    },
    [setLocale]
  );

  const dismissGpsPrompt = useCallback(() => {
    setGpsPromptDismissed(true);
    try {
      sessionStorage.setItem("cap_gps_prompt_dismissed", "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("cap_preferred_locale") as SupportedLocale | null;
      if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
        setLocaleState(saved);
        applyHtmlLocale(saved);
      }
      const autoSaved = localStorage.getItem("cap_auto_lang_by_state");
      if (autoSaved === "1") {
        setAutoLanguageByStateState(true);
      }
      if (sessionStorage.getItem("cap_gps_prompt_dismissed") === "1") {
        setGpsPromptDismissed(true);
      }
      const savedLocRaw = localStorage.getItem(USER_LOC_KEY);
      if (savedLocRaw) {
        const parsed = JSON.parse(savedLocRaw);
        if (typeof parsed?.lat === "number" && typeof parsed?.lon === "number") {
          setUserLocation(parsed);
        }
      }
    } catch {
      /* ignore */
    }
  }, [applyHtmlLocale]);

  useEffect(() => {
    async function loadGeography() {
      try {
        const [statesData, districtsData] = await Promise.all([
          api.getStates(),
          api.getDistricts(),
        ]);
        setStates(statesData);
        setDistricts(districtsData);

        const savedDistrictId = localStorage.getItem("cap_preferred_district_id");
        if (savedDistrictId) {
          const found = districtsData.find((d) => d.id === parseInt(savedDistrictId));
          if (found) {
            setSelectedDistrict(found);
            setSelectedStateId(found.state_id);
            return;
          }
        }

        if (districtsData.length > 0) {
          setSelectedDistrict(districtsData[0]);
          setSelectedStateId(districtsData[0].state_id);
        }
      } catch (err) {
        console.error("Failed to load initial geography data", err);
      }
    }
    loadGeography();
  }, []);

  const handleSetSelectedDistrict = useCallback((district: District | null) => {
    setSelectedDistrict(district);
    if (district) {
      setSelectedStateId(district.state_id);
      localStorage.setItem("cap_preferred_district_id", district.id.toString());
    } else {
      localStorage.removeItem("cap_preferred_district_id");
    }
  }, []);

  const refreshTimestamp = useCallback(() => {
    setLastUpdated(new Date());
  }, []);

  const persistCoordinates = useCallback(
    async (lat: number, lon: number, accuracyM: number | null, source: "gps" | "manual") => {
      const cleanLat = Number(lat.toFixed(5));
      const cleanLon = Number(lon.toFixed(5));
      const nextLoc: UserLocationState = {
        lat: cleanLat,
        lon: cleanLon,
        accuracyM: accuracyM != null ? Math.round(accuracyM) : null,
        source,
        updatedAt: new Date().toISOString(),
      };
      setUserLocation(nextLoc);
      setLastUpdated(new Date());
      try {
        localStorage.setItem(USER_LOC_KEY, JSON.stringify(nextLoc));
      } catch {
        /* ignore */
      }

      const prev = lastResolvedRef.current;
      const movedFar = !prev || Math.abs(prev.lat - cleanLat) > 0.01 || Math.abs(prev.lon - cleanLon) > 0.01;
      if (!movedFar) return;
      lastResolvedRef.current = { lat: cleanLat, lon: cleanLon };

      try {
        const res = await api.resolveDistrict(cleanLat, cleanLon);
        if (res.found && res.district) {
          handleSetSelectedDistrict(res.district);
          setOutsidePilotRegion(false);
          setLocationError(null);
        } else {
          setOutsidePilotRegion(true);
          setLocationError(null);
        }
      } catch {
        /* retain user's live GPS coordinates even when offline/unreachable */
      }
    },
    [handleSetSelectedDistrict]
  );

  const setManualLocation = useCallback(
    (lat: number, lon: number) => {
      void persistCoordinates(lat, lon, null, "manual");
    },
    [persistCoordinates]
  );

  const mapGeoError = useCallback((error: GeolocationPositionError) => {
    switch (error.code) {
      case error.PERMISSION_DENIED:
        setGpsPermissionState("denied");
        setLocationError("Location permission denied. Enable browser location or tap the map manually.");
        break;
      case error.POSITION_UNAVAILABLE:
        setLocationError("GPS signal unavailable right now. Check device location services.");
        break;
      case error.TIMEOUT:
        setLocationError("GPS request timed out. Try again outdoors or tap the map.");
        break;
      default:
        setLocationError("Unable to retrieve GPS position.");
    }
  }, []);

  // Single high-accuracy GPS snapshot + district check
  const detectLocation = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsPermissionState("unsupported");
      setLocationError("Geolocation is not supported by your browser.");
      return;
    }

    setIsLocating(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setGpsPermissionState("granted");
        try {
          await persistCoordinates(
            position.coords.latitude,
            position.coords.longitude,
            position.coords.accuracy ?? null,
            "gps"
          );
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        setIsLocating(false);
        mapGeoError(error);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000 }
    );
  }, [persistCoordinates, mapGeoError]);

  const stopLiveGps = useCallback(() => {
    if (typeof navigator !== "undefined" && watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsLiveGps(false);
    setIsLocating(false);
  }, []);

  const startLiveGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsPermissionState("unsupported");
      setLocationError("Live GPS watch is not supported by your browser.");
      return;
    }
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    setIsLocating(true);
    setIsLiveGps(true);
    setLocationError(null);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        setGpsPermissionState("granted");
        setIsLocating(false);
        void persistCoordinates(
          position.coords.latitude,
          position.coords.longitude,
          position.coords.accuracy ?? null,
          "gps"
        );
      },
      (error) => {
        setIsLocating(false);
        mapGeoError(error);
        if (error.code === error.PERMISSION_DENIED) {
          stopLiveGps();
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
  }, [persistCoordinates, stopLiveGps, mapGeoError]);

  const toggleLiveGps = useCallback(() => {
    if (isLiveGps) stopLiveGps();
    else startLiveGps();
  }, [isLiveGps, startLiveGps, stopLiveGps]);

  const requestGpsAccess = useCallback(async () => {
    setGpsPromptDismissed(true);
    try {
      sessionStorage.setItem("cap_gps_prompt_dismissed", "1");
    } catch {
      /* ignore */
    }
    await detectLocation();
    startLiveGps();
  }, [detectLocation, startLiveGps]);

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    if (!navigator.geolocation) {
      setGpsPermissionState("unsupported");
      return;
    }
    if (!navigator.permissions?.query) {
      setGpsPermissionState("prompt");
      return;
    }
    let permObj: PermissionStatus | null = null;
    let active = true;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (!active) return;
        permObj = status;
        setGpsPermissionState(status.state as GpsPermissionState);
        if (status.state === "granted") {
          void detectLocation();
        }
        status.onchange = () => {
          if (!active) return;
          setGpsPermissionState(status.state as GpsPermissionState);
          if (status.state === "granted") {
            void detectLocation();
          }
        };
      })
      .catch(() => {
        if (active) setGpsPermissionState("prompt");
      });
    return () => {
      active = false;
      if (permObj) permObj.onchange = null;
    };
  }, [detectLocation]);

  const activeStateObj = states.find((s) => s.id === selectedStateId) || null;
  const detectedStateLanguage: StateLanguageInfo | null =
    (userLocation && inferIndianStateFromCoords(userLocation.lat, userLocation.lon)) ||
    getStateLanguageByCode(activeStateObj?.code, activeStateObj?.name);

  useEffect(() => {
    if (!autoLanguageByState || !detectedStateLanguage) return;
    if (autoSwitchedStateRef.current === detectedStateLanguage.code) return;
    autoSwitchedStateRef.current = detectedStateLanguage.code;
    setLocale(detectedStateLanguage.defaultLocale);
  }, [autoLanguageByState, detectedStateLanguage, setLocale]);

  useEffect(() => {
    return () => {
      if (typeof navigator !== "undefined" && watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  return (
    <AppContext.Provider
      value={{
        states,
        districts,
        selectedStateId,
        selectedDistrict,
        userLocation,
        isLiveGps,
        gpsPermissionState,
        gpsPromptDismissed,
        outsidePilotRegion,
        language,
        locale,
        autoLanguageByState,
        detectedStateLanguage,
        languageModalOpen,
        selectedHazardFilter,
        isLocating,
        locationError,
        lastUpdated,
        setSelectedStateId,
        setSelectedDistrict: handleSetSelectedDistrict,
        setManualLocation,
        startLiveGps,
        stopLiveGps,
        toggleLiveGps,
        requestGpsAccess,
        dismissGpsPrompt,
        setLanguage,
        setLocale,
        setAutoLanguageByState,
        applyStateLanguage,
        setLanguageModalOpen,
        setSelectedHazardFilter,
        detectLocation,
        refreshTimestamp,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
