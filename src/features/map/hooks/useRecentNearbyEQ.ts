import { useEffect, useMemo, useState } from "react";
import { useRemoteGetRecentNearbyEQ } from "../data/remote/recentNearbyEQ";
import { RecentNearbyEQ } from "../types/earthquake";
import { isLatest } from "@/shared/utils/duration";
import { calculateDistance } from "@/shared/utils/distanceCalculator";
import useEarthquakes from "./useEarthquakes";
import useUserLocation from "./useUserLocation";
import { formatRelativeTime } from "@/shared/utils/date";

interface UseRecentNearbyEQReturn {
  earthquake?: RecentNearbyEQ | null;
  isActive?: boolean;
  distanceKM?: string;
  magnitude?: string;
  timeLapsed?: string;
  locationName?: string;
}

export default function useRecentNearbyEQ(): UseRecentNearbyEQReturn {
  const { remoteRecentNearbyEQ } = useEarthquakes();
  const { data: earthquake } = remoteRecentNearbyEQ;
  const [ isActive, setIsActive ] = useState<boolean>(false); 
  const [ timeLapsed, setTimeLapsed ] = useState<string>();
  const { userLocation } = useUserLocation();

  const distanceKM = useMemo(() => !!earthquake && !!userLocation ? calculateDistance(
    userLocation.latitude, userLocation.longitude,
    earthquake.latitude_value, earthquake.longitude_value).toFixed(2) : null, [earthquake]);

  const magnitude = useMemo(() => earthquake?.magnitude_value.toFixed(1), [earthquake]);

  const locationName = !!earthquake && earthquake.place && earthquake.place !== "Unavailable" ?
    earthquake.place : (earthquake?.text || "<Unnamed Location>");

  useEffect(() => {
    if(!earthquake) {
      setIsActive(false);
      setTimeLapsed(undefined);
      return;
    }

    const updateActivity = () => {
      setIsActive(isLatest(earthquake.OT, 60_000));
      setTimeLapsed(formatRelativeTime(earthquake.OT));
    };
    updateActivity();

    // Check regularly (every 15s) whether current RNE is active
    const interval = setInterval(updateActivity, 15_000);

    return (() => clearInterval(interval));
  }, [earthquake]);

  return { earthquake, isActive, distanceKM, magnitude, timeLapsed, locationName };
}