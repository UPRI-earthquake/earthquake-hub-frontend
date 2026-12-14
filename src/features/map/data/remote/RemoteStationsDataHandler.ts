import { sendAPIRequestThrowsException } from "@/shared/api";
import { Station } from "../../types/station";

interface StationStatusResponse {
  status: string;
  statusSince: string | null;
  activityToggleTime?: string;
  activity?: "active" | "inactive" | null;
}

export default class RemoteStationsDataHandler {
  async fetchAllStations(signal?: AbortSignal): Promise<Station[]> {
    const response = await sendAPIRequestThrowsException<never, { payload: Station[] }>({
      host: "backend",
      path: "/device/all",
      headers: { "Cache-Control": "no-cache" },
      signal,
      responseType: "json"
    });

    return response.data.payload || [];
  }

  async getStationStatus(stationCode: string, network: string, signal?: AbortSignal): Promise<StationStatusResponse> {
    const response = await sendAPIRequestThrowsException<never, { payload: StationStatusResponse }>({
      host: "backend",
      path: `/device/status?network=${network.toUpperCase()}&station=${stationCode.toUpperCase()}`,
      signal,
      responseType: "json"
    });

    return response.data.payload;
  }
}
