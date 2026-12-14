import { TypedEventTarget } from "@/shared/utils/events";
import { EarthquakeShortInfo, StreamEarthquake } from "../../types/earthquake";
import { matchesEventFilters } from "../../services/eventFilters";
import latestRangeDefaults from "../../utils/filters";
import RemoteEarthquakesDataHandler from "../remote/RemoteEarthquakesDataHandler";
import { EarthquakeNewlyAddedEvent, EarthquakeUpdateActiveListEvent, EarthquakeUpdateEvent, EarthquakeUpdateFiltersEvent, EarthquakeUpdateListEvent, EarthquakeUpdateStatusEvent } from "./earthquakes.events";
import { isLatest } from "@/shared/utils/duration";
import { areSetsEqual } from "@/shared/utils/object";

interface EarthquakeFilters {
  searchText?: string;
  scope?: "all" | "latest";
  magMin?: number;
  magMax?: number;
  startDate?: string;
  endDate?: string;
}

type EarthquakeEventsMap = { 
  "update": EarthquakeUpdateEvent;
  "new": EarthquakeNewlyAddedEvent;
  "update-list": EarthquakeUpdateListEvent;
  "update-active-list": EarthquakeUpdateActiveListEvent;
  "update-status": EarthquakeUpdateStatusEvent;
  "update-filters": EarthquakeUpdateFiltersEvent;
};

interface EarthquakesDataStatus { 
  isPending?: boolean; 
  isLoading?: boolean;
}

interface DataStore {
  earthquakes: EarthquakeShortInfo[];
  activeEarthquakes: Set<string>; // based on publicID
}


export default class EarthquakesDataHandler {
  private status: EarthquakesDataStatus = {
    isPending: true,
    isLoading: true
  };

  private pendingLiveEvents?: Map<string, StreamEarthquake>;
  private remote = new RemoteEarthquakesDataHandler();

  private filters: EarthquakeFilters = {
    searchText: "",
    scope: "latest"
  };

  private store: DataStore = {
    earthquakes: [],
    activeEarthquakes: new Set()
  };

  private eventTarget = new TypedEventTarget<EarthquakeEventsMap>();

  private activeEarthquakesTracker: ReturnType<typeof setInterval> | undefined;

  constructor() {
    const initialRange = latestRangeDefaults();
    this.filters.startDate = initialRange.startDate;
    this.filters.endDate = initialRange.endDate;
  }

  startTrackingActiveEarthquakes() {
    if (this.activeEarthquakesTracker !== undefined) return;

    // For every 1s, track active events
    this.activeEarthquakesTracker = setInterval(() => {
      const activeEarthquakesSet = new Set<string>();
      const maxDuration = 15_000;
      for(const eq of this.store.earthquakes) {
        if(isLatest(eq.OT, maxDuration)) activeEarthquakesSet.add(eq.publicID);
      }

      // If set is different, update
      if(!areSetsEqual(this.store.activeEarthquakes, activeEarthquakesSet)) {
        this.store.activeEarthquakes = activeEarthquakesSet;
        
        // Notify listeners
        this.emitEvent(new EarthquakeUpdateActiveListEvent(this.getActiveEarthquakes()));
      }
    }, 1000);
  }

  async reloadEarthquakes(signal?: AbortSignal) {
    const filters = this.getFilters();
    const liveEvents = new Map<string, StreamEarthquake>();
    this.pendingLiveEvents = liveEvents;
    this.setStatus({ isLoading: true });
    try {
      const rows = await this.remote.fetchEarthquakes(filters, signal);
      if (signal?.aborted || this.pendingLiveEvents !== liveEvents) return this.getEarthquakes();

      const current = new Map(this.store.earthquakes.map(event => [event.publicID, event]));
      const snapshot = rows.map(row => {
        liveEvents.delete(row.publicID);
        const existing = current.get(row.publicID);
        return existing && Date.parse(existing.last_modification) > Date.parse(row.last_modification)
          ? existing : row;
      });
      // Only retain absent rows received live during this request and inside its date range.
      liveEvents.forEach(event => {
        if (matchesEventFilters(event, { startDate: filters.startDate, endDate: filters.endDate })) {
          snapshot.push(event);
        }
      });
      this.store.earthquakes = snapshot;
      const earthquakes = this.getEarthquakes();
      this.emitEvent(new EarthquakeUpdateListEvent(earthquakes));
      return earthquakes;
    } finally {
      if (this.pendingLiveEvents === liveEvents) {
        this.pendingLiveEvents = undefined;
        if (!signal?.aborted) this.setStatus({ isLoading: false, isPending: false });
      }
    }
  }

  getFilters() {
    return { ...this.filters };
  }

  setFilters(filters: EarthquakeFilters) {
    for(const key in filters) {
      this.filters[key] = filters[key];
    }

    // Notify listeners
    this.emitEvent(new EarthquakeUpdateFiltersEvent(this.getFilters()));
  }


  
  getStatus() {
    return { ...this.status };
  }

  setStatus(partialStatus: EarthquakesDataStatus) {
    for(const key in partialStatus) {
      this.status[key] = partialStatus[key];
    }

    // Notify listeners
    this.emitEvent(new EarthquakeUpdateStatusEvent(this.getStatus()));
  }
  
  getEarthquakes() {
    return [...this.store.earthquakes];
  }

  getActiveEarthquakes() {
    return new Set(this.store.activeEarthquakes);
  }

  receiveEarthquakeFromStream(earthquakeData: StreamEarthquake) {
    const existingIndex = this.store.earthquakes.findIndex(e => e.publicID === earthquakeData.publicID);
    
    if(existingIndex >= 0) {
      // Ignore updates if data is stale
      const incomingVersion = Date.parse(earthquakeData.last_modification);
      const currentVersion = Date.parse(this.store.earthquakes[existingIndex].last_modification);
      if (Number.isFinite(currentVersion) && !(incomingVersion > currentVersion)) return;

      this.store.earthquakes[existingIndex] = earthquakeData;
    } else {
      this.store.earthquakes.push(earthquakeData);
    }

    this.pendingLiveEvents?.set(earthquakeData.publicID, earthquakeData);
    this.emitEvent(new EarthquakeUpdateListEvent(this.getEarthquakes()));
    this.emitEvent(new EarthquakeNewlyAddedEvent({ ...earthquakeData }));
  }

  addEventListener<K extends keyof EarthquakeEventsMap>(type: K, listener: (event: EarthquakeEventsMap[K]) => void) {
    this.eventTarget.addEventListener(type, listener);

    return listener;
  }

  removeEventListener<K extends keyof EarthquakeEventsMap>(type: K, listener: (event: EarthquakeEventsMap[K]) => void) {
    this.eventTarget.removeEventListener(type, listener);

    return listener;
  }

  private emitEvent<K extends keyof EarthquakeEventsMap>(event: EarthquakeEventsMap[K]) {
    this.eventTarget.emit(event);
  }

  destroy() {
    clearInterval(this.activeEarthquakesTracker);
    this.activeEarthquakesTracker = undefined;
  }

}
