import { TypedEventTarget } from "@/shared/utils/events";
import RemoteStationsDataHandler from "../remote/RemoteStationsDataHandler";
import { GeneralStationsUpdateFiltersEvent, GeneralStationsUpdateListEvent, GeneralStationsUpdateStatusEvent, StationUpdateEvent } from "./stations.events";
import { Station } from "../../types/station";

type GeneralStationsEventsMap = { 
  "general-update-status": GeneralStationsUpdateStatusEvent;
  "general-update-filters": GeneralStationsUpdateFiltersEvent;
  "general-update-list": GeneralStationsUpdateListEvent;
};

type StationEventsMap = { 
  "update": StationUpdateEvent;
};

interface StationsDataStatus {
  isPending?: boolean;
  isLoading?: boolean;
}

interface StationFilters {
  searchText?: string;
  statusFilter?: null | "active" | "inactive";
}

interface DataStore {
  stations: Station[];
  latestPicksCollection: {
    [stationCode: string]: string
  }
}



export default class StationsDataHandler {
  private status: StationsDataStatus = {
    isPending: true,
    isLoading: true
  };

  private pendingStatusUpdates?: Set<string>;
  private remote = new RemoteStationsDataHandler();

  private filters: StationFilters = {
    searchText: "",
    statusFilter: "active"
  };

  private store: DataStore = {
    stations: [],
    latestPicksCollection: {}
  };

  private eventTarget = new TypedEventTarget<GeneralStationsEventsMap>();
  private stationEventTargets: { [stationCode: string]: TypedEventTarget<StationEventsMap> } = {};

  async reloadStations(signal?: AbortSignal) {
    const changed = new Set<string>();
    this.pendingStatusUpdates = changed;
    try {
      const rows = await this.remote.fetchAllStations(signal);
      if (signal?.aborted || this.pendingStatusUpdates !== changed) return this.getAllStations();

      const current = new Map(this.store.stations.map(station => [station.code, station]));
      this.store.stations = rows.map(row => {
        const existing = current.get(row.code);
        if (!existing || existing.network !== row.network) return row;
        const rowVersion = this.getStationStatusVersion(row);
        const keepStatus = Number.isFinite(rowVersion)
          ? this.getStationStatusVersion(existing) > rowVersion
          : changed.has(row.code);
        if (!keepStatus) return row;
        return { ...row, activity: existing.activity, status: existing.status,
          statusSince: existing.statusSince, activityToggleTime: existing.activityToggleTime };
      });
    } finally {
      if (this.pendingStatusUpdates === changed) this.pendingStatusUpdates = undefined;
    }

    const allStations = this.getAllStations();
    this.emitEvent(new GeneralStationsUpdateListEvent(allStations));

    // Update instances of each station
    for(const station of allStations) {
      this.emitStationEvent(station.code, new StationUpdateEvent({ ...station }));
    }

    return allStations;
  }

  getFilters() {
    return { ...this.filters };
  }

  setFilters(filters: StationFilters) {
    for(const key in filters) {
      this.filters[key] = filters[key];
    }

    // Notify listeners
    this.emitEvent(new GeneralStationsUpdateFiltersEvent(this.getFilters()));
  }


  
  getStatus() {
    return { ...this.status };
  }

  setStatus(partialStatus: StationsDataStatus) {
    for(const key in partialStatus) {
      this.status[key] = partialStatus[key];
    }

    // Notify listeners
    this.emitEvent(new GeneralStationsUpdateStatusEvent(this.getStatus()));
  }
  
  getAllStations() {
    return [...this.store.stations];
  }

  getStation(stationCode: string): Station | null {
    const stationData = this.store.stations.find(s => s.code === stationCode);
    return stationData ? {...stationData} : null;
  }

  async reloadStationStatus(stationCode: string, network: string, signal?: AbortSignal) {
    const rawStationsStatus = await this.remote.getStationStatus(stationCode, network, signal);
    if (!rawStationsStatus || signal?.aborted) return;

    this.setStationStatus(stationCode, 
      rawStationsStatus.activity, 
      rawStationsStatus.status as StationStatus, 
      rawStationsStatus.statusSince ?? rawStationsStatus.activityToggleTime);
  }

  async reloadUnversionedStationStatus(stationCode: string, signal: AbortSignal) {
    const station = this.getStation(stationCode);
    if (station && !Number.isFinite(this.getStationStatusVersion(station))) {
      await this.reloadStationStatus(stationCode, station.network, signal);
    }
  }

  private getStationStatusVersion(station: Station) {
    const statusSince = Date.parse(station.statusSince ?? "");
    return Number.isFinite(statusSince) ? statusSince : Date.parse(station.activityToggleTime ?? "");
  }

  private setStationStatus(stationCode: string, activity: StationActivity, status: StationStatus, statusSince?: string) {
    const stationData = this.store.stations.find(s => s.code === stationCode);
    if(!stationData) return;
    const currentVersion = this.getStationStatusVersion(stationData);
    const incomingVersion = Date.parse(statusSince ?? "");
    if (Number.isFinite(currentVersion) && !(incomingVersion > currentVersion)) return;
    const activityChanged = stationData.activity !== activity;

    stationData.activity = activity;
    stationData.status = status;
    stationData.statusSince = statusSince;
    this.pendingStatusUpdates?.add(stationCode);

    // Notify listeners
    this.emitStationEvent(stationCode, new StationUpdateEvent({ ...stationData }));
    if (activityChanged) this.emitEvent(new GeneralStationsUpdateListEvent(this.getAllStations()));
  }

  receivePickFromStream(stationCode: string, timestamp: string) {
    // Try update latest pick for station
    const prevLatestPick = this.store.latestPicksCollection[stationCode];
    if(!prevLatestPick || prevLatestPick.localeCompare(timestamp) === -1) {
      this.store.latestPicksCollection[stationCode] = timestamp;
    }
  }

  receiveStationStatusFromStream(stationCode: string, activity: StationActivity, status: StationStatus, statusSince: string) {
    this.setStationStatus(stationCode, activity, status, statusSince);
  }

  getStationLatestPick(stationCode: string): string | null {
    return this.store.latestPicksCollection[stationCode] || null;
  }


  /* ==== GENERAL EVENTS ==== */
  addEventListener<K extends keyof GeneralStationsEventsMap>(type: K, listener: (event: GeneralStationsEventsMap[K]) => void) {
    this.eventTarget.addEventListener(type, listener);

    return listener;
  }

  removeEventListener<K extends keyof GeneralStationsEventsMap>(type: K, listener: (event: GeneralStationsEventsMap[K]) => void) {
    this.eventTarget.removeEventListener(type, listener);

    return listener;
  }

  private emitEvent<K extends keyof GeneralStationsEventsMap>(event: GeneralStationsEventsMap[K]) {
    this.eventTarget.emit(event);
  }


  /* ==== STATION-SPECIFIC EVENTS ==== */
  private getStationEventsTarget(stationCode: string) {
    if(!this.stationEventTargets[stationCode]) {
      this.stationEventTargets[stationCode] = new TypedEventTarget();
    }

    return this.stationEventTargets[stationCode];
  }

  addStationEventListener<K extends keyof StationEventsMap>(stationCode: string, type: K, listener: (event: StationEventsMap[K]) => void) {
    this.getStationEventsTarget(stationCode).addEventListener(type, listener);

    return listener;
  }

  removeStationEventListener<K extends keyof StationEventsMap>(stationCode: string, type: K, listener: (event: StationEventsMap[K]) => void) {
    this.getStationEventsTarget(stationCode).removeEventListener(type, listener);

    return listener;
  }

  private emitStationEvent<K extends keyof StationEventsMap>(stationCode: string, event: StationEventsMap[K]) {
    this.getStationEventsTarget(stationCode).emit(event);
  }
}
