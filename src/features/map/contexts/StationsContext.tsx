import { useCallback, createContext, useEffect, useState, useRef, useMemo } from "react";
import useMapView from "../hooks/useMapView";
import { useQuery } from "@tanstack/react-query";
import { Station, StationsDataFilter } from "../types/station";
import { filterAndSortStations } from "../services/stationFilters";
import { Marker } from "leaflet";


interface StationsContextType {
  allStations: Station[];
  viewableStations: Station[];
  markerRefs: React.RefObject<Map<string, Marker>>;
  filters: StationsDataFilter;
  updateFilters: (filters: StationsDataFilter) => void;
  isPending: boolean;
  isLoading: boolean;
  counts: {
    active: number;
    inactive: number;
  }
  fetchStations: () => void;
  showStationPopup: (stationCode: string) => void;
}

export const StationsContext = createContext<StationsContextType | undefined>(undefined);

export function StationsProvider({ children }: { children: React.ReactNode}) {
  const { stationsDataHandler } = useMapView();
  const [allStations, setAllStations] = useState(stationsDataHandler.getAllStations());
  const [filters, _setFilters] = useState(stationsDataHandler.getFilters());

  const initialStates = stationsDataHandler.getStatus();
  const [isPending, setIsPending] = useState(initialStates.isPending);
  const [isLoading, setIsLoading] = useState(initialStates.isLoading);

  const markerRefs = useRef<Map<string, Marker>>(new Map());
  const showStationPopup = useCallback((stationCode: string) => {
    markerRefs.current.get(stationCode)?.openPopup();
  }, [allStations]);
  
  // Ephemeral helper for fetching stations
  const fetchStationsQuery = useQuery({
    queryKey: ["stations"],
    queryFn: () => stationsDataHandler.reloadStations(),
    retry: 3,
    enabled: false   // do not automatically run, must be triggered via `fetchStations`
  });

  useEffect(() => stationsDataHandler.setStatus({ isPending: fetchStationsQuery.isFetching }), [stationsDataHandler, fetchStationsQuery.isFetching]);
  useEffect(() => stationsDataHandler.setStatus({ isLoading: fetchStationsQuery.isLoading }), [stationsDataHandler, fetchStationsQuery.isLoading]);

  const { refetch } = fetchStationsQuery;
  const fetchStations = useCallback(() => {
    refetch();
  }, [refetch]);
  
  const counts = useMemo(
    () => ({
      active: (allStations || []).filter(
        (s) => String(s.activity || '').toLowerCase() === 'active',
      ).length,
      inactive: (allStations || []).filter(
        (s) => String(s.activity || '').toLowerCase() !== 'active',
      ).length,
    }),
    [allStations],
  );

  
  // Connect and listen to events from StationsDataHandler
  useEffect(() => {
    // Load initial values
    setAllStations(stationsDataHandler.getAllStations());
    _setFilters(stationsDataHandler.getFilters());

    const initialStates = stationsDataHandler.getStatus();
    setIsPending(initialStates.isPending);
    setIsLoading(initialStates.isLoading);
    

    const onUpdateListListener = stationsDataHandler.addEventListener(
      "general-update-list", (event) => setAllStations(event.stations));
      
    const onUpdateStatusListener = stationsDataHandler.addEventListener(
      "general-update-status", (event) => {
        setIsLoading(event.status.isLoading);
        setIsPending(event.status.isPending);
      });
      
    const onUpdateFiltersListener = stationsDataHandler.addEventListener(
      "general-update-filters", (event) => _setFilters(event.filters));


    return (() => {
      stationsDataHandler.removeEventListener("general-update-list", onUpdateListListener);
      stationsDataHandler.removeEventListener("general-update-status", onUpdateStatusListener);
      stationsDataHandler.removeEventListener("general-update-filters", onUpdateFiltersListener);
    });
  }, [stationsDataHandler]);

  // Update viewable stations when filters are updated
  const viewableStations = useMemo(() => {
    return filterAndSortStations(allStations, filters);
  }, [allStations, filters]);

  const updateFilters = (filters) => stationsDataHandler.setFilters(filters);

  return (<StationsContext.Provider value={{
    allStations, 
    viewableStations, 
    filters, 
    markerRefs,
    updateFilters, 
    isPending, 
    isLoading, 
    counts,
    fetchStations,
    showStationPopup
  }}>{children}</StationsContext.Provider>);
}