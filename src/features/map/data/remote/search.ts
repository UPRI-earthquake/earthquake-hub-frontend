import { useQuery,  } from "@tanstack/react-query";

import { SearchCategory, SearchResultsData, SearchResultsPlace } from "../../types/search";
import { sendAPIRequestFromReactQuery } from "@/shared/api";

interface RemoteSearchResponse {
  status: number;
  message: string;
  payload: SearchResultsData;
}

export function useRemoteSearch(keyword: string, category: SearchCategory) {
  return useQuery({
    enabled: !!keyword,
    queryKey: [ "search", category, keyword ],
    placeholderData: (previousData) => previousData,
    keepPreviousData: true,
    staleTime: 0, // caching is disabled for ephemeral search
    queryFn: async (): Promise<SearchResultsData> => {
      const response = await sendAPIRequestFromReactQuery<never, RemoteSearchResponse>({
        host: "backend",
        path: `/search?category=${category}&keyword=${encodeURIComponent(keyword)}`
      });

      return response.payload;
    }
  });
}