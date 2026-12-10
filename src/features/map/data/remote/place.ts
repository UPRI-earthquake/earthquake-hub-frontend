import { useQuery } from "@tanstack/react-query";

import { Place } from "../../types/place";
import { sendAPIRequestFromReactQuery } from "@/shared/api";

interface RemoteGetPlaceDetailsResponse {
  status: number;
  message: string;
  payload: Place;
}

export function useRemoteGetPlaceDetails(placeID: number | undefined | null) {
  return useQuery({
    queryKey: [ "place", placeID ],
    enabled: !!placeID,
    queryFn: async (): Promise<Place> => {
      const response = await sendAPIRequestFromReactQuery<never, RemoteGetPlaceDetailsResponse>({
        host: "backend",
        path: `/places/${placeID}`
      });

      return response.payload;
    }
  });
}