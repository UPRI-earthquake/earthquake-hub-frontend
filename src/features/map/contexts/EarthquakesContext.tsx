import { useCallback, createContext, useEffect, useState, useRef } from "react";
import { EarthquakesDataFilter, EarthquakeShortInfo } from "../types/earthquake";
import useMapView from "../hooks/useMapView";
import { useQuery, useQueryClient, UseQueryResult } from "@tanstack/react-query";
import { EarthquakePopupRef } from "../ui/components/canvas/overlays/popups/EarthquakePopup";
import { EarthquakeInfo } from "@/features/earthquake-details/types/earthquake";
import { useRemoteGetRecentNearbyEQ } from "../data/remote/recentNearbyEQ";
import useUserLocation from "../hooks/useUserLocation";


interface EarthquakesContextType {
  earthquakes: EarthquakeShortInfo[];
  activeEarthquakes: Set<string>;
  filters: EarthquakesDataFilter;
  popupRef?: React.MutableRefObject<EarthquakePopupRef>;
  updateFilters: (filters: EarthquakesDataFilter, triggerFetch?: boolean) => void;
  isPending: boolean;
  isLoading: boolean;
  fetchEarthquakes: () => void;
  showEarthquakePopup: (publicID: string) => void;

  remoteRecentNearbyEQ: UseQueryResult<EarthquakeInfo, unknown>;
}

export const EarthquakesContext = createContext<EarthquakesContextType | undefined>(undefined);

export function EarthquakesProvider({ children }: { children: React.ReactNode}) {
  const { earthquakesDataHandler } = useMapView();
  const [earthquakes, setEarthquakes] = useState(earthquakesDataHandler.getEarthquakes());
  const [filters, _setFilters] = useState(earthquakesDataHandler.getFilters());

  const initialStates = earthquakesDataHandler.getStatus();
  const [isPending, setIsPending] = useState(initialStates.isPending);
  const [isLoading, setIsLoading] = useState(initialStates.isLoading);

  const [activeEarthquakes, setActiveEarthquakes] = useState(earthquakesDataHandler.getActiveEarthquakes());
  
  const popupRef = useRef<EarthquakePopupRef>();

  // Ephemeral helper for fetching earthquakes
  const queryClient = useQueryClient();
  const fetchEarthquakesQuery = useQuery({
    queryKey: ["earthquakes"],
    queryFn: ({ signal }) => earthquakesDataHandler.reloadEarthquakes(signal),
    retry: 3,
    enabled: false   // do not automatically run, must be triggered via `fetchEarthquakes`
  });

  useEffect(() => earthquakesDataHandler.setStatus({ isPending: fetchEarthquakesQuery.isFetching }), [earthquakesDataHandler, fetchEarthquakesQuery.isFetching]);
  useEffect(() => earthquakesDataHandler.setStatus({ isLoading: fetchEarthquakesQuery.isLoading }), [earthquakesDataHandler, fetchEarthquakesQuery.isLoading]);

  const { refetch } = fetchEarthquakesQuery;
  const fetchEarthquakes = useCallback(() => {
    // React Query shares the initial in-flight request even when its date range has changed.
    void queryClient.cancelQueries({ queryKey: ["earthquakes"], exact: true });
    void refetch();
  }, [queryClient, refetch]);
  
  
  // Connect and listen to events from EarthquakesDataHandler
  useEffect(() => {
    // Load initial values
    setEarthquakes(earthquakesDataHandler.getEarthquakes());
    setActiveEarthquakes(earthquakesDataHandler.getActiveEarthquakes());
    _setFilters(earthquakesDataHandler.getFilters());

    const initialStates = earthquakesDataHandler.getStatus();
    setIsPending(initialStates.isPending);
    setIsLoading(initialStates.isLoading);


    const onNewlyAddedListener = earthquakesDataHandler.addEventListener(
      "new", () => remoteRecentNearbyEQ.refetch());
    

    const onUpdateListListener = earthquakesDataHandler.addEventListener(
      "update-list", (event) => setEarthquakes(event.earthquakes));

    const onUpdateActiveListListener = earthquakesDataHandler.addEventListener(
      "update-active-list", (event) => setActiveEarthquakes(event.activeEarthquakes));
      
    const onUpdateStatusListener = earthquakesDataHandler.addEventListener(
      "update-status", (event) => {
        setIsLoading(event.status.isLoading);
        setIsPending(event.status.isPending);
      });
      
    const onUpdateFiltersListener = earthquakesDataHandler.addEventListener(
      "update-filters", (event) => _setFilters(event.filters));


    return (() => {
      earthquakesDataHandler.removeEventListener("new", onNewlyAddedListener);
      earthquakesDataHandler.removeEventListener("update-list", onUpdateListListener);
      earthquakesDataHandler.removeEventListener("update-active-list", onUpdateActiveListListener);
      earthquakesDataHandler.removeEventListener("update-status", onUpdateStatusListener);
      earthquakesDataHandler.removeEventListener("update-filters", onUpdateFiltersListener);
    });
  }, [earthquakesDataHandler]);


  const updateFilters = (filters, triggerFetch = true) => {
    earthquakesDataHandler.setFilters(filters);
    if(triggerFetch) fetchEarthquakes();
  };
 
  const showEarthquakePopup = useCallback((publicID: string) => {
    const earthquakeDetails = earthquakes.find(e => e.publicID === publicID);
    if(!earthquakeDetails) return;

    popupRef.current?.open(earthquakeDetails);
  }, [earthquakes]);

  const { userLocation } = useUserLocation();
  const remoteRecentNearbyEQ = useRemoteGetRecentNearbyEQ(userLocation?.latitude, userLocation?.longitude);
  
  
  return (<EarthquakesContext.Provider value={{
    earthquakes, 
    activeEarthquakes,
    filters, 
    popupRef,
    updateFilters, 
    isPending, 
    isLoading, 
    fetchEarthquakes,
    showEarthquakePopup,

    remoteRecentNearbyEQ
  }}>{children}</EarthquakesContext.Provider>);
}