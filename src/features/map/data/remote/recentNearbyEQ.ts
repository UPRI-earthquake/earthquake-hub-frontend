import { EarthquakeInfo } from "@/features/earthquake-details/types/earthquake";
import { sendAPIRequestFromReactQuery } from "@/shared/api";
import { useQuery } from "@tanstack/react-query";

interface RemoteGetRecentNearbyEQResponse {
  status: number;
  message: string;
  payload: EarthquakeInfo;
}

export function useRemoteGetRecentNearbyEQ(userLat: number, userLong: number) {
  return useQuery({
    enabled: Number.isFinite(userLat) && Number.isFinite(userLong),
    queryKey: [ "rne", userLat, userLong ],
    queryFn: async () => {
      if(!Number.isFinite(userLat) || !Number.isFinite(userLong)) return null;

      const response = await sendAPIRequestFromReactQuery<never, RemoteGetRecentNearbyEQResponse>({
        host: "backend",
        path: `/eq-events/recent-nearby?lat=${userLat}&long=${userLong}`
      });

      return response.payload || null;
    }
  });
}