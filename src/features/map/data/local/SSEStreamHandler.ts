import { devlog, devwarn } from "@/shared/utils/devlog";
import { getAPIURL } from '@/shared/api';
import { BUFFERED_STREAM_EVENT_NAMES, STREAM_EVENT_NAMES, type StreamEventName } from '../../configs/constants';
import StationsDataHandler from './StationsDataHandler';
import EarthquakesDataHandler from './EarthquakesDataHandler';
import type { StreamEarthquake } from '../../types/earthquake';

const FIRST_OPEN_TIMEOUT_MS = 15_000;

const RETRY_DELAYS_MS = [1_000, 3_000, 10_000];
type Dataset = 'earthquakes' | 'stations';
const DATASETS: Dataset[] = ['earthquakes', 'stations'];

type StreamMessage = { name: StreamEventName; data: unknown };

interface DataHandlers { stations: StationsDataHandler, earthquakes: EarthquakesDataHandler }

export default class SSEStreamHandler {
  
  private eventSource: EventSource | null = null;
  private lifetime = new AbortController();
  private connected = false;
  private failedSnapshots: Dataset[] = [];
  private retryAttempt = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private refreshRequested = false;
  private bufferedEvents: StreamMessage[] | null = [];

  
  private dataHandlers: DataHandlers;

  constructor(
    dataHandlers: DataHandlers,
    private onDisconnected: (offline: boolean) => void,
    private onSnapshotFailure: (failed: Dataset[]) => void,
  ) {
    this.dataHandlers = dataHandlers;
  }


  async initialize() {
    const url = getAPIURL("backend", "/messaging");
    const EventSourceConstructor = typeof window !== 'undefined' && 'EventSource' in window
      ? window.EventSource
      : (await import('event-source-polyfill')).EventSourcePolyfill;
    const { signal } = this.lifetime;
    if (signal.aborted) return;
    const eventSource = new EventSourceConstructor(url);
    this.eventSource = eventSource;
    
    let needsSnapshotRefresh = false;
    eventSource.addEventListener('error', () => {
      if (signal.aborted) return;
      needsSnapshotRefresh = true;
      this.connected = false;
      clearTimeout(this.retryTimer);
      this.onDisconnected(true);
      devwarn('EventSource error (may be reconnecting)');
    });
    eventSource.addEventListener('open', () => {
      if (signal.aborted) return;
      this.connected = true;
      this.retryAttempt = 0;
      this.onDisconnected(false);
      if (!needsSnapshotRefresh) return;
      needsSnapshotRefresh = false;
      this.refreshRequested = true;
      if (!this.bufferedEvents) void this.refreshSnapshots();
    });

    for (const name of STREAM_EVENT_NAMES) {
      eventSource.addEventListener(name, (e: MessageEvent<string>) => {
        if (signal.aborted) return;
        try {
          const data: unknown = JSON.parse(e.data);
          if (this.bufferedEvents && BUFFERED_STREAM_EVENT_NAMES.includes(name)) {
            this.bufferedEvents.push({ name, data });
          } else {
            this.handleMessage(name, data);
          }
        } catch (error) {
          devwarn('Could not parse stream event', name, error);
        }
      });
    }

    await this.waitForFirstOpen(eventSource, signal, () => {
      needsSnapshotRefresh = true;
      this.onDisconnected(true);
    });
    if (!signal.aborted) await this.refreshSnapshots(true);
  }

  private waitForFirstOpen(eventSource: EventSource, signal: AbortSignal, onTimeout: () => void) {
    return new Promise<void>((resolve) => {
      function finish() {
        clearTimeout(timeout);
        eventSource.removeEventListener('open', onOpen);
        eventSource.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
        resolve();
      }

      const onOpen = () => finish();
      const onError = () => finish();
      const onAbort = () => finish();
      const timeout = setTimeout(() => { onTimeout(); finish(); }, FIRST_OPEN_TIMEOUT_MS);
      eventSource.addEventListener('open', onOpen);
      eventSource.addEventListener('error', onError);
      signal.addEventListener('abort', onAbort);
    });
  }

  retryFailedSnapshots() {
    if (this.lifetime.signal.aborted || !this.connected || this.bufferedEvents || !this.failedSnapshots.length) return;
    clearTimeout(this.retryTimer);
    void this.refreshSnapshots(false, this.failedSnapshots);
  }

  private async refreshSnapshots(initializing = false, datasets = DATASETS) {
    // Replay live updates after the snapshots so a REST response cannot overwrite them.
    const { signal } = this.lifetime;
    const bufferedEvents = this.bufferedEvents ?? [];
    this.bufferedEvents = bufferedEvents;

    do {
      this.refreshRequested = false;
      const snapshots = datasets.map(dataset => dataset === 'earthquakes'
        ? this.dataHandlers.earthquakes.reloadEarthquakes(signal)
        : this.dataHandlers.stations.reloadStations(signal));
      if (initializing) {
        await Promise.all(snapshots);
      } else {
        const results = await Promise.allSettled(snapshots);
        if (signal.aborted) return;
        this.failedSnapshots = datasets.filter((_, index) => results[index].status === 'rejected');
        this.onSnapshotFailure(this.failedSnapshots);
      }
      if (!signal.aborted) await this.refreshBufferedStationStatuses(bufferedEvents, signal, initializing);
      initializing = false;
      datasets = DATASETS; // A reconnect during a retry requires both snapshots.
    } while (this.refreshRequested && !signal.aborted);

    if (signal.aborted) return;
    clearTimeout(this.retryTimer);
    if (!this.failedSnapshots.length) this.retryAttempt = 0;
    else if (this.connected && this.retryAttempt < RETRY_DELAYS_MS.length) {
      const delay = RETRY_DELAYS_MS[this.retryAttempt];
      this.retryAttempt += 1;
      this.retryTimer = setTimeout(() => this.retryFailedSnapshots(), delay);
    }
    this.bufferedEvents = null;
    for (const { name, data } of bufferedEvents) {
      if (signal.aborted) break;
      this.handleMessage(name, data);
    }
  }

  private async refreshBufferedStationStatuses(events: StreamMessage[], signal: AbortSignal, initializing: boolean) {
    // Some backends omit status versions from the station list. Read the version only for affected stations.
    const checkedStations = new Set<string>();
    let nextEvent = 0;
    while (nextEvent < events.length && !signal.aborted) {
      const pending = [];
      for (const { name, data } of events.slice(nextEvent)) {
        if (name !== 'STATION_STATUS') continue;
        const station = (data as { station?: unknown } | null)?.station;
        if (typeof station !== 'string' || checkedStations.has(station)) continue;
        checkedStations.add(station);
        pending.push(this.dataHandlers.stations.reloadUnversionedStationStatus(station, signal));
      }
      nextEvent = events.length;
      if (!pending.length) return;
      if (initializing) {
        await Promise.all(pending);
      } else {
        for (const result of await Promise.allSettled(pending)) {
          if (result.status === 'rejected' && !signal.aborted) {
            devwarn('Could not read station status version', result.reason);
          }
        }
      }
    }
  }

  private handleMessage(name: StreamEventName, data: unknown) {
    try {
      this.processStationStreamMessage(name, data);
    } catch (error) {
      devwarn('Could not process stream event', name, error);
    }
  }

  private processStationStreamMessage(eventName: StreamEventName, raw: unknown) {
    devlog("[STREAM] Event received: ", eventName, { raw });
    switch(eventName) {
      case "SC_PICK": {
        const { stationCode, timestamp } = raw as { stationCode: string; timestamp: string };
        this.dataHandlers.stations.receivePickFromStream(stationCode, timestamp);
        break;
      }
      case "SC_EVENT":
        this.dataHandlers.earthquakes.receiveEarthquakeFromStream(raw as StreamEarthquake);
        break;
      case "STATION_STATUS": {
        const { station, activity, status, statusSince } = raw as {
          station: string;
          activity: StationActivity;
          status: StationStatus;
          statusSince: string;
        };
        this.dataHandlers.stations.receiveStationStatusFromStream(station, activity, status, statusSince);
        break;
      }
    }
  }


  destroy() {
    // Close SSE Stream
    this.lifetime.abort();
    clearTimeout(this.retryTimer);
    if (this.bufferedEvents) this.bufferedEvents.length = 0;
    this.eventSource?.close();
    this.eventSource = null;
  }
}
