import { useCallback, createContext, useEffect, useState, useRef, useMemo } from "react";
import { EarthquakesDataFilter, EarthquakeShortInfo, RecentNearbyEQ } from "../types/earthquake";
import useMapView from "../hooks/useMapView";
import { useQuery, useQueryClient, UseQueryResult } from "@tanstack/react-query";
import { EarthquakePopupRef } from "../ui/components/canvas/overlays/popups/EarthquakePopup";
import { EarthquakeInfo } from "@/features/earthquake-details/types/earthquake";
import { useRemoteGetRecentNearbyEQ } from "../data/remote/recentNearbyEQ";
import useUserLocation from "@/shared/hooks/useUserLocation";
import { isLatest } from "@/shared/utils/duration";
import { formatRelativeTime } from "@/shared/utils/date";
import { calculateDistance } from "@/shared/utils/distanceCalculator";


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

  recentNearbyEQ: {
    info?: RecentNearbyEQ | null;
    isActive?: boolean;
    distanceKM?: string;
    magnitude?: string;
    timeLapsed?: string;
    locationName?: string;
  }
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


  // ====== RECENT NEARBY EARTHQUAKES ====== /
  const { userLocation } = useUserLocation();
  const remoteRecentNearbyEQ = useRemoteGetRecentNearbyEQ(userLocation?.latitude, userLocation?.longitude);
  
  const { data: recentNearbyEQ } = remoteRecentNearbyEQ;
  const [ isRNEActive, setIsRNEActive ] = useState<boolean>(false); 
  const [ rneTimeLapsed, setRNETimeLapsed ] = useState<string>();

  const rneDistanceKM = useMemo(() => !!recentNearbyEQ && !!userLocation ? calculateDistance(
    userLocation.latitude, userLocation.longitude,
    recentNearbyEQ.latitude_value, recentNearbyEQ.longitude_value).toFixed(2) : null, [recentNearbyEQ]);

  const rneMagnitude = useMemo(() => recentNearbyEQ?.magnitude_value.toFixed(1), [recentNearbyEQ]);

  const rneLocationName = !!recentNearbyEQ && recentNearbyEQ.place && recentNearbyEQ.place !== "Unavailable" ?
    recentNearbyEQ.place : (recentNearbyEQ?.text || "<Unnamed Location>");

  useEffect(() => {
    if(!recentNearbyEQ) {
      setIsRNEActive(false);
      setRNETimeLapsed(undefined);
      return;
    }

    const updateActivity = () => {
      setIsRNEActive(isLatest(recentNearbyEQ.OT, 60_000));
      setRNETimeLapsed(formatRelativeTime(recentNearbyEQ.OT));
    };
    updateActivity();

    // Check regularly (every 15s) whether current RNE is active
    const interval = setInterval(updateActivity, 15_000);

    return (() => clearInterval(interval));
  }, [recentNearbyEQ]);
  

  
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

    recentNearbyEQ: {
      info: recentNearbyEQ,
      isActive: isRNEActive,
      distanceKM: rneDistanceKM,
      magnitude: rneMagnitude,
      timeLapsed: rneTimeLapsed,
      locationName: rneLocationName
    }
  }}>{children}</EarthquakesContext.Provider>);
}