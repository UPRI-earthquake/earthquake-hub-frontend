import { RecentNearbyEQ } from "../types/earthquake";

interface UseRecentNearbyEQReturn {
  earthquake: RecentNearbyEQ;
}

export default function useRecentNearbyEQ(): UseRecentNearbyEQReturn {
  // TODO: Dummy only
  const earthquake: RecentNearbyEQ = {
    publicID: "eq-test",
    OT: "2026-12-11 10:28:01.000 +0800",
    depth_value: 10,
    latitude_value: 14.63297630167661, 
    longitude_value: 121.07394391600603,
    magnitude_value: 6.8,
    place: "Quezon City",
  };

  return { earthquake };
}